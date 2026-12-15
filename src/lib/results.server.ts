import { createClient } from "@supabase/supabase-js";
import { agentCity } from "./results-cities";
import { addDays, emptyOverview, parseResultsFilters, previousRange, todayIst } from "./results.model";
import type { CallsBreakdown, CallsOverview, ResultsAgent, ResultsCampaign, ResultsFilters, ResultsInsights, ResultsOption, ResultsOverview } from "./results.types";
function client() {
  const url = process.env.SUPABASE_URL; const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Results data is unavailable");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
async function context(input: ResultsFilters) {
  const { requireSessionRead } = await import("./write-auth.server"); await requireSessionRead();
  const { campaignReadScope } = await import("./blue-dots-auth.server");
  const scope = await campaignReadScope({ ...input, cityCampaign: undefined as string | undefined, dateFrom: undefined as string | undefined });
  const db = client();
  const { data, error } = await db.from("program_agents").select("agent_id,name,program").in("program", ["kkb", "dkb"]).limit(201);
  if (error) throw new Error(error.message);
  if ((data?.length ?? 0) > 200) throw new Error("Results supports up to 200 registered agents");
  const registry = (data ?? []).map((a: { agent_id: string; name: string; program: string }) => ({ ...a, city: agentCity(a) }));
  const forced = scope.cityCampaign === "Hubli-Dharwad";
  const filters = { ...input, ...(forced ? { program: "kkb" as const, city: "hubli" as const } : {}) };
  const ids = [...new Set(registry.filter((a) => (!filters.program || a.program === filters.program) && (!filters.city || a.city === filters.city) && (!filters.agentId || a.agent_id === filters.agentId)).map((a) => a.agent_id))];
  return { db, registry, filters, ids, cutoff: forced ? scope.dateFrom : undefined };
}
function bounds(filters: ResultsFilters, cutoff?: string) {
  const to = filters.to ?? (filters.from ? addDays(filters.from, 365) : todayIst());
  const from = filters.from ?? addDays(to, -365);
  const valid = parseResultsFilters({ ...filters, from, to });
  return { from: cutoff && from < cutoff ? cutoff : valid.from!, to: valid.to! };
}
function params(c: Awaited<ReturnType<typeof context>>, range: { from: string | null; to: string | null }) { return { p_from: range.from, p_to: range.to, p_program: c.filters.program ?? null, p_agent_ids: c.ids, p_direction: c.filters.direction ?? null }; }
async function overview(c: Awaited<ReturnType<typeof context>>, range: { from: string; to: string }): Promise<ResultsOverview> {
  if (!c.ids.length || range.from > range.to) return emptyOverview();
  const { data, error } = await c.db.rpc("results_overview", params(c, range)); if (error) throw new Error(error.message);
  const result = data as ResultsOverview;
  return { ...result, agents: result.agents.map((a: ResultsAgent) => ({ ...a, city: c.registry.find((r) => r.agent_id === a.agent_id)?.city ?? null })) };
}
export async function loadResultsOptions(input: ResultsFilters): Promise<ResultsOption[]> {
  const c = await context(input); if (!c.ids.length) return [];
  const { data, error } = await c.db.rpc("results_filter_options", params(c, { from: c.cutoff ?? null, to: null })); if (error) throw new Error(error.message);
  return (data as ResultsOption[]).map((a) => ({ ...a, city: c.registry.find((r) => r.agent_id === a.agent_id)?.city ?? null }));
}
export async function loadResultsOverview(input: ResultsFilters) { const c = await context(input); return overview(c, bounds(c.filters, c.cutoff)); }
export async function loadResultsInsights(input: ResultsFilters): Promise<ResultsInsights> {
  const c = await context(input);
  if (!input.from || !input.to) return { previous: null, previousAgents: [], previousRange: null };
  const range = previousRange(input.from, input.to);
  if (c.cutoff && range.to < c.cutoff) return { previous: null, previousAgents: [], previousRange: null };
  const scopedRange = { ...range, from: c.cutoff && range.from < c.cutoff ? c.cutoff : range.from };
  const result = await overview(c, scopedRange);
  return { previous: result.kpis, previousAgents: result.agents, previousRange: scopedRange };
}
export async function loadResultsCampaigns(input: ResultsFilters): Promise<ResultsCampaign[]> {
  const c = await context(input); const range = bounds(c.filters, c.cutoff); if (!c.ids.length || range.from > range.to) return [];
  const { data, error } = await c.db.rpc("results_recent_campaigns", params(c, range)); if (error) throw new Error(error.message);
  return (data as ResultsCampaign[]).map((a) => ({ ...a, city: c.registry.find((r) => r.agent_id === a.agent_id)?.city ?? null }));
}
function emptyCalls(): CallsBreakdown { return { funnel: { called: 0, reached: 0, spoke: 0, stayed: 0, engaged_reported: 0, engaged: 0, jobs_shown: 0, applied_reported: 0, applied: 0, calls: 0, connected_calls: 0, spoke_calls: 0 }, stages: { voicemail: 0, no_words: 0, opening: 0, short_talk: 0, talk: 0, unread: 0 }, hours: [], weekdays: [], tries: [], attempts: [], agents: [] }; }
async function calls(c: Awaited<ReturnType<typeof context>>, range: { from: string; to: string }): Promise<CallsBreakdown> {
  if (!c.ids.length || range.from > range.to) return emptyCalls();
  const { data, error } = await c.db.rpc("calls_overview", params(c, range)); if (error) throw new Error(error.message);
  return data as CallsBreakdown;
}
/** Calls overview: this range plus the same-length range just before it, in one round trip from the page. */
export async function loadCallsOverview(input: ResultsFilters): Promise<CallsOverview> {
  const c = await context(input); const range = bounds(c.filters, c.cutoff);
  const prev = input.from && input.to ? previousRange(input.from, input.to) : null;
  const usable = prev && !(c.cutoff && prev.to < c.cutoff) ? { ...prev, from: c.cutoff && prev.from < c.cutoff ? c.cutoff : prev.from } : null;
  // A failed comparison range must not blank the current range.
  const [now, previous] = await Promise.all([calls(c, range), usable ? calls(c, usable).catch(() => null) : Promise.resolve(null)]);
  return { now, previous, previousRange: usable };
}
