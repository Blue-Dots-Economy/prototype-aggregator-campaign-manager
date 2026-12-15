import { createServerFn } from "@tanstack/react-start";
import type { CampaignAgg, City, Program, SheetRow } from "./campaigns-model";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE = 1000;
const MAX_ROWS = 200_000;
/** Days read before `from` so a campaign's previous same-type campaign can be found. */
export const LOOKBACK_DAYS = 30;
const COLS = "campaign_type,campaign_date,language,city_campaign,call_outcome,call_answered,applied_to_job,tried_to_apply,job_status,drop_reason,raw_js:data->raw->>job_status,call_dt:data->>call_datetime_ist";

export interface CampaignTable { campaigns: CampaignAgg[]; readFrom: string; truncated: boolean }

/** Pilot only: per campaign day counts from the program sheet rows, read-only. */
export const fetchCampaignTable = createServerFn({ method: "GET" })
  .inputValidator((d: { program: string; from: string; to: string; city?: string }) => {
    if (d.program !== "kkb" && d.program !== "dkb") throw new Error("Invalid program");
    if (!DATE.test(d.from) || !DATE.test(d.to)) throw new Error("Dates must be YYYY-MM-DD");
    const city = d.city === "GZB" || d.city === "KA" ? d.city : undefined;
    return { program: d.program as Program, from: d.from, to: d.to, city: city as City | undefined };
  })
  .handler(async ({ data }): Promise<CampaignTable> => {
    const { requirePilot } = await import("../write-auth.server");
    await requirePilot();
    const { sbForRead } = await import("../db.server");
    const { aggregateCampaigns, cityOf, mergeProjectRows } = await import("./campaigns-model");
    const readFrom = new Date(Date.parse(`${data.from}T00:00:00Z`) - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
    // shortcut: rows with no campaign_date (about 1k old KKB rows) are not read; fine while syncs write ISO dates.
    const readAll = async (db: ReturnType<typeof sbForRead>) => {
      const page = (offset: number) =>
        db.from("call_rows").select(COLS, offset === 0 ? { count: "exact" } : undefined)
          .eq("program", data.program).gte("campaign_date", readFrom).lte("campaign_date", data.to)
          .order("id").range(offset, offset + PAGE - 1);
      const first = await page(0);
      if (first.error) { console.error("[campaign-table]", first.error); throw new Error("The call sheet could not be read"); }
      const total = Math.min(first.count ?? 0, MAX_ROWS);
      const rows = [...((first.data ?? []) as unknown as SheetRow[])];
      const offsets: number[] = [];
      for (let o = PAGE; o < total; o += PAGE) offsets.push(o);
      for (let i = 0; i < offsets.length; i += 5) {
        const pages = await Promise.all(offsets.slice(i, i + 5).map(page));
        for (const p of pages) {
          if (p.error) { console.error("[campaign-table]", p.error); throw new Error("The call sheet could not be read"); }
          rows.push(...((p.data ?? []) as unknown as SheetRow[]));
        }
      }
      return { rows, truncated: (first.count ?? 0) > MAX_ROWS };
    };
    // KKB Hubli-Dharwad rows live in the KA project (same routing as sbForRead); everything else in the main one.
    const kaProject = data.program === "kkb" && Boolean(process.env.KA_SUPABASE_SERVICE_ROLE_KEY);
    const main = data.city === "KA" && kaProject ? null : await readAll(sbForRead(data.program));
    const ka = kaProject && data.city !== "GZB" ? await readAll(sbForRead("kkb", "KA")) : null;
    const rows = mergeProjectRows(main?.rows ?? [], ka?.rows ?? null);
    const truncated = Boolean(main?.truncated || ka?.truncated);
    const scoped = data.city ? rows.filter((r) => cityOf(r) === data.city) : rows;
    return { campaigns: aggregateCampaigns(data.program, scoped), readFrom, truncated };
  });
