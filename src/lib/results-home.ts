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

export interface DayPoint { date: string; calls: number; answered: number; engaged: number; applied: number; highIntent: number }

/** Per-day rows of several payloads, summed by date and sorted. */
export function dailyOf(payloads: (AggregatePayload | undefined)[]): DayPoint[] {
  const byDate = new Map<string, DayPoint>();
  for (const p of payloads) {
    for (const r of p?.aggregates.perDay ?? []) {
      const date = r.date || r.day;
      if (!date) continue;
      const d = byDate.get(date) ?? { date, calls: 0, answered: 0, engaged: 0, applied: 0, highIntent: 0 };
      d.calls += r.rows || 0;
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

export interface MovedRow { label: string; calls: number; prevCalls: number; connect: number | null; prevConnect: number | null; applied: number; prevApplied: number }

/** What moved: per program, calls, connect rate and results now vs the previous period, biggest call swing first. */
export function movedRows(now: Partial<Record<Program, AggregatePayload>>, prev: Partial<Record<Program, AggregatePayload>>): MovedRow[] {
  const rows: MovedRow[] = [];
  for (const program of ["kkb", "dkb"] as const) {
    const n = now[program]?.metrics; const p = prev[program]?.metrics;
    if (!n && !p) continue;
    const result = program === "kkb" ? "applicationsTotal" : "newJobsPosted";
    rows.push({
      label: program.toUpperCase(),
      calls: num(n, "totalCalls"), prevCalls: num(p, "totalCalls"),
      connect: ratio(num(n, "answeredCalls"), num(n, "totalCalls")), prevConnect: ratio(num(p, "answeredCalls"), num(p, "totalCalls")),
      applied: num(n, result), prevApplied: num(p, result),
    });
  }
  return rows.sort((a, b) => Math.abs(b.calls - b.prevCalls) - Math.abs(a.calls - a.prevCalls));
}
