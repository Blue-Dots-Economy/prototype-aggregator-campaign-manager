// Pure helpers for the pilot Results page (/results). It copies the Results layout of the
// bluedotsdashboard app but reads the same campaign data as Campaign Overview.
import type { AggregatePayload, CampaignListItem, ProgramMetricsRaw } from "./snapshot.functions";

export type Program = "kkb" | "dkb";
export interface Range { from: string; to: string }

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Today in IST as YYYY-MM-DD. */
export function todayIst(now = Date.now()): string {
  return iso(now + 5.5 * 3_600_000);
}

/** The last `days` days up to and including `to`. */
export function lastDays(days: number, to = todayIst()): Range {
  return { from: iso(Date.parse(to) - (days - 1) * DAY), to };
}

/** The same number of days just before `r`. */
export function previousRange(r: Range): Range {
  const len = Math.round((Date.parse(r.to) - Date.parse(r.from)) / DAY) + 1;
  const to = iso(Date.parse(r.from) - DAY);
  return { from: iso(Date.parse(to) - (len - 1) * DAY), to };
}

/** A numeric metric from the RPC payload; anything missing or non-numeric is 0. */
export function num(m: ProgramMetricsRaw | undefined, key: string): number {
  const v = m?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

export const ratio = (n: number, d: number): number | null => (d > 0 ? n / d : null);

/** Change of a rate in percentage points; null when either side has no base. */
export function pointsChange(cur: number | null, prev: number | null): number | null {
  return cur == null || prev == null ? null : (cur - prev) * 100;
}

/** Relative change in percent; null when there is nothing to compare with. */
export function pctChange(cur: number, prev: number | null | undefined): number | null {
  return prev == null || prev === 0 ? null : ((cur - prev) / prev) * 100;
}

/** Jobs applied to on KKB calls, the one "applications" number of the Results pages. null when the data source did not report it. */
export function applicationsOf(m: ProgramMetricsRaw | undefined): number | null {
  if (typeof m?.totalApplications !== "number") return null;
  return m.totalApplications === 0 && num(m, "applicationsSubmitted") > 0 ? null : m.totalApplications;
}

export interface DayPoint { date: string; /** Rows uploaded: the daily data has no dialled count. */ rows: number; answered: number; engaged: number; applied: number; highIntent: number }

/** Per-day rows of several payloads, summed by date and sorted. */
export function dailyOf(payloads: (AggregatePayload | undefined)[]): DayPoint[] {
  const byDate = new Map<string, DayPoint>();
  for (const p of payloads) {
    for (const r of p?.aggregates.perDay ?? []) {
      const date = r.date || r.day;
      if (!date) continue;
      const d = byDate.get(date) ?? { date, rows: 0, answered: 0, engaged: 0, applied: 0, highIntent: 0 };
      d.rows += r.rows || 0;
      d.answered += r.answered || 0;
      d.engaged += r.engaged || 0;
      d.applied += r.converted || 0;
      d.highIntent += r.high_intent || 0;
      byDate.set(date, d);
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** One count list from several payloads' label/count arrays, largest first. */
export function countsOf<T>(rows: T[][], label: (r: T) => string, count: (r: T) => number): { label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const list of rows) for (const r of list) {
    const l = (label(r) || "").trim() || "Not recorded";
    m.set(l, (m.get(l) ?? 0) + (count(r) || 0));
  }
  return [...m.entries()].map(([l, c]) => ({ label: l, count: c })).filter((r) => r.count > 0).sort((a, b) => b.count - a.count);
}

export interface RecentCampaign extends CampaignListItem { program: Program }

/** Both programs' campaigns, newest first. */
export function recentCampaigns(lists: Partial<Record<Program, CampaignListItem[]>>, limit = 12): RecentCampaign[] {
  const all: RecentCampaign[] = [];
  for (const program of ["kkb", "dkb"] as const) for (const c of lists[program] ?? []) all.push({ ...c, program });
  return all.sort((a, b) => (b.campaignDate ?? "").localeCompare(a.campaignDate ?? "") || b.totalCalls - a.totalCalls).slice(0, limit);
}

export interface MovedRow { label: string; calls: number; prevCalls: number; connect: number | null; prevConnect: number | null; applied: number | null; prevApplied: number | null }

/** What moved: per program, calls, connect rate and results now vs the previous period, biggest call swing first. */
export function movedRows(now: Partial<Record<Program, AggregatePayload>>, prev: Partial<Record<Program, AggregatePayload>>): MovedRow[] {
  const rows: MovedRow[] = [];
  for (const program of ["kkb", "dkb"] as const) {
    const n = now[program]?.metrics; const p = prev[program]?.metrics;
    if (!n && !p) continue;
    const result = (m: ProgramMetricsRaw | undefined) => (program === "kkb" ? applicationsOf(m) : num(m, "newJobsPosted"));
    rows.push({
      label: program.toUpperCase(),
      calls: num(n, "totalCalls"), prevCalls: num(p, "totalCalls"),
      connect: ratio(num(n, "answeredCalls"), num(n, "totalCalls")), prevConnect: ratio(num(p, "answeredCalls"), num(p, "totalCalls")),
      applied: result(n), prevApplied: result(p),
    });
  }
  return rows.sort((a, b) => Math.abs(b.calls - b.prevCalls) - Math.abs(a.calls - a.prevCalls));
}

/** Whole IST days `from`..`to` (both included) as ISO instants, the form the Blue Dots reads take. */
export function istInstants(r: Range): { from: string; to: string } {
  return {
    from: new Date(Date.parse(`${r.from}T00:00:00+05:30`)).toISOString(),
    to: new Date(Date.parse(`${r.to}T00:00:00+05:30`) + DAY).toISOString(),
  };
}

/** Blue Dots instances in scope for a state filter: UP holds Ghaziabad, KA holds Hubli-Dharwad. */
export function instancesFor(state: string): ("UP" | "KA")[] {
  return state === "GZB" ? ["UP"] : state === "KA" ? ["KA"] : ["UP", "KA"];
}

export interface ProfileTotals { joined: number; profiles: number; live: number; appliedInApp: number; withLocation: number; liveCounted: number }

type SeekerCounts = { signedUp: number; started: number; live: number; applied: number; fields: { total: number; location: number } };

/** Sums the seeker side of every arm of one or more district reads. */
export function profileTotals(reads: ({ arms: Record<string, { seekers: SeekerCounts }> } | undefined)[]): ProfileTotals {
  const t: ProfileTotals = { joined: 0, profiles: 0, live: 0, appliedInApp: 0, withLocation: 0, liveCounted: 0 };
  for (const r of reads) for (const a of Object.values(r?.arms ?? {})) {
    t.joined += a.seekers.signedUp; t.profiles += a.seekers.started; t.live += a.seekers.live;
    t.appliedInApp += a.seekers.applied; t.withLocation += a.seekers.fields.location; t.liveCounted += a.seekers.fields.total;
  }
  return t;
}

export interface StoryInput {
  calls: number; answered: number; people: number; engagedCalls: number; kkbAnswered: number; highIntent: number;
  appliedPeople: number; applications: number; applicationsKnown: boolean;
  /** null while Blue Dots profiles are loading or failed. */
  joined: number | null; joinedByCall: number | null;
  /** Set when the joined count covers a wider area than the calls. */
  joinedArea?: string;
  /** Employers who posted, not posts. */
  jobsPosted: number; openings: number;
}

const int = (n: number) => Math.round(n).toLocaleString("en-IN");
/** "1 call", "2 calls". */
const count = (n: number, one: string, many: string) => `${int(n)} ${Math.round(n) === 1 ? one : many}`;

/** The page link: city, calls and dates. Anything unknown, impossible or in the future is dropped, so the page falls back to its defaults. */
export type ResultsSearch = { city?: "GZB" | "KA"; calls?: "outbound" | "inbound"; from?: string; to?: string };
export function resultsSearch(s: Record<string, unknown>, today = todayIst()): ResultsSearch {
  const day = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d && d <= today;
  const dates = day(s.from) && day(s.to) && s.from <= s.to ? { from: s.from, to: s.to } : {};
  return { ...(s.city === "GZB" || s.city === "KA" ? { city: s.city } : {}), ...(s.calls === "outbound" || s.calls === "inbound" ? { calls: s.calls } : {}), ...dates };
}

/** The period in plain sentences, one per step of the page; sentences about unknown or zero numbers are left out. */
export function storySummary(i: StoryInput): string[] {
  const out = [`The bots made ${count(i.calls, "call", "calls")} and ${int(i.answered)} (${i.calls ? ((i.answered / i.calls) * 100).toFixed(1) : "0.0"}%) ${i.answered === 1 ? "was" : "were"} answered; job seeker bots reached ${count(i.people, "person", "different people")}.`];
  if (i.kkbAnswered) out.push(`${count(i.engagedCalls, "job seeker call", "job seeker calls")} became a real conversation, and ${count(i.highIntent, "person clearly wants", "people clearly want")} a job now.`);
  out.push(i.applicationsKnown ? `${count(i.appliedPeople, "person", "people")} applied to ${count(i.applications, "job", "jobs")} on a call.` : `${count(i.appliedPeople, "person", "people")} applied to a job on a call.`);
  if (i.joined) out.push(`${count(i.joined, "person", "people")} joined Blue Dots${i.joinedArea ? ` in ${i.joinedArea}` : ""}${i.joinedByCall ? `, ${int(i.joinedByCall)} of them through a bot call` : ""}.`);
  if (i.jobsPosted) out.push(`${count(i.jobsPosted, "employer", "employers")} posted new jobs, with ${count(i.openings, "opening", "openings")}.`);
  return out;
}
