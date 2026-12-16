// Campaign figures for the pilot Campaigns pages, counted from program sheet rows (call_rows).
// One meaning per word: uploaded = every row, dialled = rows the bot actually rang,
// answered = a person picked up (voicemail apart), outcome = KKB applied (submitted) or DKB job checked.

export type Program = "kkb" | "dkb";
export type City = "GZB" | "KA";

export interface SheetRow {
  campaign_type: string | null;
  campaign_date: string | null;
  language: string | null;
  city_campaign: string | null;
  call_outcome: string | null;
  call_answered: boolean | null;
  applied_to_job: boolean | null;
  tried_to_apply: boolean | null;
  job_status: string | null;
  raw_js: string | null;
  drop_reason: string | null;
  call_dt: string | null;
  /** data->jobs_applied: the sheet's list of jobs applied to (KKB). */
  jobs_applied?: unknown;
}

export interface Totals { uploaded: number; dialled: number; answered: number; voicemail: number; outcome: number; failed: number }

export interface CampaignAgg extends Totals {
  type: string;
  date: string;
  /** null when the rows span both cities or neither is known. */
  city: City | null;
  /** IST hour of the call, dialled rows only. */
  hours: { hour: number; dialled: number; answered: number }[];
  /** Why answered calls ended without the outcome, most common first. */
  reasons: { reason: string; count: number }[];
}

export const CITY_NAME: Record<City, string> = { GZB: "Ghaziabad", KA: "Hubli-Dharwad" };

const lower = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

// Same rule as get_campaign_list.
export function cityOf(r: Pick<SheetRow, "city_campaign" | "language">): City | null {
  if (r.city_campaign === "Ghaziabad" || lower(r.language) === "hindi") return "GZB";
  if (r.city_campaign === "Hubli-Dharwad" || lower(r.language) === "kannada") return "KA";
  return null;
}

/** KKB: outcome is not pending and not "not dialled". DKB sheets have no not-dialled rows. */
export function isDialled(program: Program, outcome: string | null): boolean {
  if (program === "dkb") return true;
  const o = lower(outcome);
  return o !== "pending" && !o.startsWith("not dial");
}

export const isVoicemail = (outcome: string | null) => /voice\s*mail/.test(lower(outcome));

/**
 * The campaign day of a row, same rule as get_campaign_list: an Excel serial or ISO campaign_date,
 * else the IST call date. Rows the sync stored with an empty or display-format date are kept this way.
 */
export function rowDate(r: Pick<SheetRow, "campaign_date" | "call_dt">): string | null {
  const s = r.campaign_date ?? ""; // untrimmed, exactly as get_campaign_list tests it
  if (/^[0-9]{4,6}$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Number(s) * 86_400_000).toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dt = r.call_dt ?? "";
  return /^\d{4}-\d{2}-\d{2}/.test(dt) ? dt.slice(0, 10) : null;
}

/** KKB applied, same rule as get_campaign_list: applied_to_job, or a non-empty jobs_applied list. */
export const appliedKkb = (r: Pick<SheetRow, "applied_to_job" | "jobs_applied">) =>
  r.applied_to_job === true || (Array.isArray(r.jobs_applied) && r.jobs_applied.length > 0);

const emptyTotals = (): Totals => ({ uploaded: 0, dialled: 0, answered: 0, voicemail: 0, outcome: 0, failed: 0 });

export function aggregateCampaigns(program: Program, rows: SheetRow[]): CampaignAgg[] {
  const groups = new Map<string, CampaignAgg & { cities: Set<City | null>; hourMap: Map<number, { dialled: number; answered: number }>; reasonMap: Map<string, number> }>();
  for (const r of rows) {
    const type = (r.campaign_type ?? "").trim();
    const date = rowDate(r) ?? "";
    if (!type || !date) continue;
    const key = `${type}|${date}`;
    let g = groups.get(key);
    if (!g) {
      g = { type, date, city: null, ...emptyTotals(), hours: [], reasons: [], cities: new Set(), hourMap: new Map(), reasonMap: new Map() };
      groups.set(key, g);
    }
    g.cities.add(cityOf(r));
    g.uploaded++;
    if (!isDialled(program, r.call_outcome)) continue;
    g.dialled++;
    const voicemail = isVoicemail(r.call_outcome);
    if (voicemail) g.voicemail++;
    const answered = r.call_answered === true && !voicemail;
    const hour = /^\d{4}-\d{2}-\d{2}[ T](\d{2})/.exec(r.call_dt ?? "")?.[1];
    if (hour !== undefined) {
      const h = g.hourMap.get(Number(hour)) ?? { dialled: 0, answered: 0 };
      h.dialled++;
      if (answered) h.answered++;
      g.hourMap.set(Number(hour), h);
    }
    if (!answered) continue;
    g.answered++;
    const reached = program === "kkb"
      ? appliedKkb(r)
      : ["active", "closed"].includes(lower(r.job_status) || lower(r.raw_js));
    if (reached) g.outcome++;
    else {
      if (program === "kkb" && r.tried_to_apply === true) g.failed++;
      const reason = (r.drop_reason ?? "").trim();
      if (reason) g.reasonMap.set(reason, (g.reasonMap.get(reason) ?? 0) + 1);
    }
  }
  return [...groups.values()]
    .map(({ cities, hourMap, reasonMap, ...c }) => ({
      ...c,
      city: cities.size === 1 ? [...cities][0] : null,
      hours: [...hourMap].map(([hour, v]) => ({ hour, ...v })).sort((a, b) => a.hour - b.hour),
      reasons: [...reasonMap].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.type.localeCompare(b.type));
}

/** The campaign type without its day number or date tokens: KKB_Hindi_Day24 -> KKB_Hindi. */
export function campaignFamily(type: string): string {
  return type
    .split("_")
    .filter((p) => p && !/^day\d+$/i.test(p) && !/^\d+$/.test(p) && !/^\d{1,2}[a-z]{3,9}$/i.test(p))
    .join("_");
}

/** The latest earlier campaign of the same family in the same city. */
export function previousSameType(list: CampaignAgg[], c: CampaignAgg): CampaignAgg | null {
  const family = campaignFamily(c.type);
  let best: CampaignAgg | null = null;
  for (const o of list) {
    if (o.date >= c.date || o.city !== c.city || campaignFamily(o.type) !== family) continue;
    if (!best || o.date > best.date) best = o;
  }
  return best;
}

/** The other city's campaigns on the same day, summed. */
export function sameDayOtherCity(list: CampaignAgg[], c: CampaignAgg): (Totals & { city: City; campaigns: number }) | null {
  if (!c.city) return null;
  const city: City = c.city === "GZB" ? "KA" : "GZB";
  const same = list.filter((o) => o.date === c.date && o.city === city);
  if (same.length === 0) return null;
  const t = emptyTotals();
  for (const o of same) for (const k of Object.keys(t) as (keyof Totals)[]) t[k] += o[k];
  return { ...t, city, campaigns: same.length };
}

export const rate = (n: number, d: number): number | null => (d > 0 ? n / d : null);
export const answerRate = (t: Totals) => rate(t.answered, t.dialled);
export const outcomeRate = (t: Totals) => rate(t.outcome, t.answered);

export type SortKey = "date" | "type" | "city" | "uploaded" | "dialled" | "answered" | "answerRate" | "outcome" | "outcomeRate";

export function sortCampaigns(list: CampaignAgg[], key: SortKey, dir: "asc" | "desc"): CampaignAgg[] {
  const value = (c: CampaignAgg): string | number | null =>
    key === "answerRate" ? answerRate(c) : key === "outcomeRate" ? outcomeRate(c) : key === "city" ? c.city ?? "" : c[key];
  const sign = dir === "asc" ? 1 : -1;
  return list.slice().sort((a, b) => {
    const x = value(a), y = value(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // blanks last either way
    return (x < y ? -1 : x > y ? 1 : 0) * sign;
  });
}

/** KKB Hubli-Dharwad rows live in the KA project: when it was read, take KA rows only from there. */
export function mergeProjectRows(main: SheetRow[], ka: SheetRow[] | null): SheetRow[] {
  if (!ka) return main;
  return [...main.filter((r) => cityOf(r) !== "KA"), ...ka];
}
