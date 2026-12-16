import { createServerFn } from "@tanstack/react-start";
import type { CampaignAgg, City, Program, SheetRow } from "./campaigns-model";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE = 1000;
const MAX_ROWS = 200_000;
/** Days read before `from` so a campaign's previous same-type campaign can be found. */
export const LOOKBACK_DAYS = 30;
const COLS = "id,campaign_type,campaign_date,language,city_campaign,call_outcome,call_answered,applied_to_job,tried_to_apply,job_status,drop_reason,raw_js:data->raw->>job_status,call_dt:data->>call_datetime_ist,jobs_applied:data->jobs_applied";

export interface CampaignTable {
  campaigns: CampaignAgg[];
  readFrom: string;
  truncated: boolean;
  /** Rows read for the period that have no campaign type, so no row of the table can hold them. */
  noType?: number;
  /** Rows (any date) whose campaign date and call date are both unusable, so they fit no period. */
  noDate?: number;
}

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
    const { aggregateCampaigns, cityOf, mergeProjectRows, rowDate } = await import("./campaigns-model");
    const readFrom = new Date(Date.parse(`${data.from}T00:00:00Z`) - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
    type Row = SheetRow & { id: string };
    type Db = ReturnType<typeof sbForRead>;
    // < next day, not <= to: a campaign_date stored with a time ("2026-12-16 09:00") still falls on its day.
    const toNext = new Date(Date.parse(`${data.to}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    // Keyset paging on id: inserts and deletes by a sheet sync running during the read cannot shift pages.
    // shortcut: a sync that rewrites a row's campaign_date between ISO and non-ISO mid-read can count it twice or miss it; rare.
    const readChain = async (db: Db, dates: "iso" | "other", lo: string | null, hi: string | null, cap: number) => {
      const rows: Row[] = [];
      let last: string | null = null;
      while (rows.length < cap) {
        let q = db.from("call_rows").select(COLS).eq("program", data.program);
        q = dates === "iso" ? q.like("campaign_date", "20__-__-__*").gte("campaign_date", readFrom).lt("campaign_date", toNext) : q.or("campaign_date.is.null,campaign_date.not.like.20__-__-__*");
        if (lo) q = q.gte("id", lo);
        if (hi) q = q.lt("id", hi);
        if (last) q = q.gt("id", last);
        const { data: page, error } = await q.order("id").limit(PAGE);
        if (error) { console.error("[campaign-table]", error); throw new Error("The call sheet could not be read"); }
        const got = (page ?? []) as unknown as Row[];
        // Stop only on an empty page, so a server row cap below PAGE cannot end the read early.
        if (got.length === 0) return { rows, truncated: false };
        rows.push(...got);
        last = got[got.length - 1].id;
      }
      return { rows, truncated: true };
    };
    // The ISO read is split into 8 id ranges read in parallel (uuid order = hex order), to keep the old speed.
    const RANGES = ["0", "2", "4", "6", "8", "a", "c", "e"].map((h, i, a) => [i ? `${h}0000000-0000-0000-0000-000000000000` : null, a[i + 1] ? `${a[i + 1]}0000000-0000-0000-0000-000000000000` : null] as const);
    const readAll = async (db: Db, dates: "iso" | "other") => {
      if (dates === "other") return readChain(db, dates, null, null, MAX_ROWS);
      const parts = await Promise.all(RANGES.map(([lo, hi]) => readChain(db, dates, lo, hi, MAX_ROWS / RANGES.length)));
      return { rows: parts.flatMap((p) => p.rows), truncated: parts.some((p) => p.truncated) };
    };
    const readProject = async (db: Db) => {
      // The two reads are disjoint (ISO pattern vs not). ISO campaign dates are filtered in the database; empty or display-format dates are read and dated here
      // from the call date, the same fallback get_campaign_list uses.
      const [iso, other] = await Promise.all([
        readAll(db, "iso"),
        readAll(db, "other"),
      ]);
      let noDate = 0;
      const dated = other.rows.filter((r) => {
        const d = rowDate(r);
        if (!d) { noDate++; return false; }
        return d >= readFrom && d <= data.to;
      });
      return { rows: [...iso.rows, ...dated], truncated: iso.truncated || other.truncated, noDate };
    };
    // KKB Hubli-Dharwad rows live in the KA project (same routing as sbForRead); everything else in the main one.
    const kaProject = data.program === "kkb" && Boolean(process.env.KA_SUPABASE_SERVICE_ROLE_KEY);
    const [main, ka] = await Promise.all([
      data.city === "KA" && kaProject ? null : readProject(sbForRead(data.program)),
      kaProject && data.city !== "GZB" ? readProject(sbForRead("kkb", "KA")) : null,
    ]);
    const rows = mergeProjectRows(main?.rows ?? [], ka?.rows ?? null);
    const truncated = Boolean(main?.truncated || ka?.truncated);
    const scoped = data.city ? rows.filter((r) => cityOf(r) === data.city) : rows;
    const inPeriod = (r: SheetRow) => { const d = rowDate(r); return d !== null && d >= data.from && d <= data.to; };
    const noType = scoped.filter((r) => !(r.campaign_type ?? "").trim() && inPeriod(r)).length;
    return { campaigns: aggregateCampaigns(data.program, scoped), readFrom, truncated, noType, noDate: (main?.noDate ?? 0) + (ka?.noDate ?? 0) };
  });
