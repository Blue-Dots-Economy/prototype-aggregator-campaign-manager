import { z } from "zod";
import type { AgentRow, ResultsAgent, ResultsFilters, ResultsMetrics, ResultsOverview } from "./results.types";
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => { const d = new Date(`${s}T00:00:00Z`); return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s; }, "Invalid calendar date");
const schema = z.object({ from: date.optional(), to: date.optional(), program: z.enum(["kkb", "dkb"]).optional(), direction: z.enum(["outbound", "inbound"]).optional(), city: z.enum(["gzb", "hubli"]).optional(), agentId: z.string().min(1).max(64).optional() }).strict();
export function addDays(value: string, days: number): string { return new Date(new Date(`${value}T00:00:00Z`).getTime() + days * 86400000).toISOString().slice(0, 10); }
export function parseResultsFilters(value: unknown): ResultsFilters {
  const data = schema.parse(value ?? {});
  if (data.from && data.to && data.from > data.to) [data.from, data.to] = [data.to, data.from];
  if (data.from && data.to && new Date(data.to).getTime() - new Date(data.from).getTime() > 365 * 86400000) throw new Error("Date range must be at most 366 days");
  return data;
}
export function todayIst(): string { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
export function previousRange(from: string, to: string) { const len = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1; return { from: addDays(from, -len), to: addDays(from, -1) }; }
export function ratio(n: number, d: number): number | null { return d > 0 ? n / d : null; }
export function delta(now: number | null, before: number | null, rate: boolean): string | null {
  if (now === null || before === null || (!rate && before === 0)) return null;
  const change = rate ? (now - before) * 100 : ((now - before) / before) * 100;
  return `${change > 0 ? "+" : ""}${change.toFixed(1)}${rate ? " pp" : "%"}`;
}
export function emptyMetrics(): ResultsMetrics { return { calls: 0, connected: 0, out_calls: 0, out_connected: 0, engaged_reported: 0, engaged: 0, applied_reported: 0, applied: 0, applications: 0, stayed_calls: 0, avg_duration_s: null, loc_asked: 0, loc_pin: 0, loc_area: 0, loc_near: 0, loc_any: 0, recorded: 0, headline_reported: 0, counts: {}, first_day: null, last_day: null }; }
export function emptyOverview(): ResultsOverview { return { kpis: { ...emptyMetrics(), people: 0, people_reached: 0, people_stayed: 0, people_seekers: 0, people_applied: 0 }, daily: [], agents: [], dropReasons: [], dropTotal: 0 }; }
export function movedAgent(a: ResultsAgent): AgentRow { return { agent: a.agent_id, calls: a.calls, appliedReported: a.applied_reported, applied: a.applied, outConnected: a.out_connected, outbound: a.out_calls, loc: { any: a.loc_any, asked: a.loc_asked } }; }
export function sumAgents(rows: ResultsAgent[]): ResultsMetrics {
  const out = emptyMetrics(); let talk = 0;
  const keys = ["calls", "connected", "out_calls", "out_connected", "engaged_reported", "engaged", "applied_reported", "applied", "applications", "stayed_calls", "loc_asked", "loc_pin", "loc_area", "loc_near", "loc_any", "recorded", "headline_reported"] as const;
  for (const row of rows) { for (const key of keys) out[key] += row[key]; talk += (row.avg_duration_s ?? 0) * row.connected; for (const [key, n] of Object.entries(row.counts)) out.counts[key] = (out.counts[key] ?? 0) + n; }
  out.avg_duration_s = out.connected ? talk / out.connected : null; return out;
}
