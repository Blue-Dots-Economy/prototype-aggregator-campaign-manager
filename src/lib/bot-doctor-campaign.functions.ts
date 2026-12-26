import { createServerFn } from "@tanstack/react-start";
import type { DoctorCallRow, DoctorSummary } from "./bot-doctor/campaign";
// campaign_date is text and may carry a time ("2026-12-17 10:00"), so the end bound is "before the next day".
const nextDay = (d: string) => new Date(Date.parse(d + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10);

export type BotDoctorInput = { from: string; to: string; state?: "all" | "GZB" | "KA"; program?: "all" | "kkb" | "dkb" };
export type BotDoctorResult = DoctorSummary & { cap: number; capped: boolean };

/** Latest answered calls read per request: transcripts are heavy, so the whole range is never read. */
export const DOCTOR_CAP = 1200;
const PAGE = 400;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CITY = { GZB: "Ghaziabad", KA: "Hubli-Dharwad" } as const;

/**
 * Fixed-rule findings on the latest answered calls in the range, from call_rows (campaign data).
 * Read only: nothing is stored. Results pilot login only.
 */
export const fetchBotDoctor = createServerFn({ method: "GET" })
  .inputValidator((d: BotDoctorInput): BotDoctorInput => {
    if (!d || !DAY.test(d.from) || !DAY.test(d.to) || d.from > d.to) throw new Error("Pick a valid date range");
    if (d.state && !["all", "GZB", "KA"].includes(d.state)) throw new Error("Invalid city");
    if (d.program && !["all", "kkb", "dkb"].includes(d.program)) throw new Error("Invalid program");
    return { from: d.from, to: d.to, state: d.state ?? "all", program: d.program ?? "all" };
  })
  .handler(async ({ data }): Promise<BotDoctorResult> => {
    const { requireSessionRead } = await import("./write-auth.server");
    const { isResultsPilot } = await import("@/auth/permissions");
    const email = await requireSessionRead();
    if (!isResultsPilot(email)) throw new Error("Unauthorized");

    const { sbForRead, usesSecondProject } = await import("./db.server");
    const { summarise } = await import("./bot-doctor/campaign");
    const programs = data.program === "all" ? (["kkb", "dkb"] as const) : [data.program as "kkb" | "dkb"];
    // KKB Hubli-Dharwad rows live in the KA project; sbForRead falls back to the main one without its key.
    type Source = { p: "kkb" | "dkb"; client: ReturnType<typeof sbForRead>; city: string | null };
    const sources = programs.flatMap((p): Source[] => {
      if (data.state === "KA") return [{ p, client: sbForRead(p, "KA"), city: CITY.KA }];
      // The Ghaziabad-only project holds many calls with no city (see rpcRegion in snapshot.functions), so a city filter there drops them.
      if (data.state === "GZB") return [{ p, client: sbForRead(p), city: usesSecondProject(p) ? null : CITY.GZB }];
      return p === "kkb" ? [{ p, client: sbForRead(p), city: null }, { p, client: sbForRead(p, "KA"), city: CITY.KA }] : [{ p, client: sbForRead(p), city: null }];
    });
    const perSource = Math.ceil(DOCTOR_CAP / sources.length);
    const pages = await Promise.all(sources.map(async ({ p, client, city }) => {
      const out: DoctorCallRow[] = [];
      while (out.length < perSource) {
        let q = client.from("call_rows")
          .select("call_id, program, campaign_date, city_campaign, language, data")
          .eq("program", p).eq("call_answered", true)
          .gte("campaign_date", data.from).lt("campaign_date", nextDay(data.to));
        if (city) q = q.eq("city_campaign", city);
        const { data: rows, error } = await q
          .order("campaign_date", { ascending: false }).order("id", { ascending: false })
          .range(out.length, Math.min(out.length + PAGE, perSource) - 1);
        if (error) throw new Error(error.message);
        out.push(...((rows ?? []) as unknown as DoctorCallRow[]));
        if (!rows || rows.length < PAGE) break;
      }
      return out;
    }));
    // The KKB "all" read can hit the same project twice when there is no KA key: keep each call once.
    const seen = new Set<string>();
    const rows = pages.flat().filter((r) => { const k = `${r.program}|${r.call_id}`; if (seen.has(k)) return false; seen.add(k); return true; });
    const capped = pages.some((p) => p.length >= perSource);
    return { ...summarise(rows), cap: DOCTOR_CAP, capped };
  });

