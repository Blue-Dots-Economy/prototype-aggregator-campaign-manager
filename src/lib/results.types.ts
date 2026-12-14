import type { ResultsCity } from "./results-cities";
export interface ResultsFilters { from?: string; to?: string; program?: "kkb" | "dkb"; agentId?: string; city?: ResultsCity; direction?: "outbound" | "inbound" }
export interface ResultsMetrics {
  calls: number; connected: number; out_calls: number; out_connected: number;
  engaged_reported: number; engaged: number; applied_reported: number; applied: number; applications: number;
  stayed_calls: number; avg_duration_s: number | null; loc_asked: number; loc_pin: number; loc_area: number; loc_near: number; loc_any: number;
  recorded: number; headline_reported: number; counts: Record<string, number>; first_day: string | null; last_day: string | null;
}
export interface ResultsKpis extends ResultsMetrics { people: number; people_reached: number; people_stayed: number; people_seekers: number; people_applied: number }
export interface ResultsAgent extends ResultsMetrics { agent_id: string; agent_name: string | null; program: "kkb" | "dkb"; city: ResultsCity | null }
export interface ResultsDaily extends ResultsMetrics { day: string | null }
export interface ResultsOverview { kpis: ResultsKpis; daily: ResultsDaily[]; agents: ResultsAgent[]; dropReasons: { label: string; calls: number }[]; dropTotal: number }
export interface ResultsOption { agent_id: string; agent_name: string | null; program: "kkb" | "dkb"; calls: number; first_day: string | null; last_day: string | null; city: ResultsCity | null }
export interface ResultsCampaign { batch_id: string; name: string | null; agent_id: string; agent_name: string | null; program: "kkb" | "dkb"; city: ResultsCity | null; first_day: string | null; last_day: string | null; calls: number; answered: number; people: number; reached: number; stayed: number; people_applied: number; recorded: number; main_applied: number; main_posted: number; loc_asked: number; loc_any: number }
export interface ResultsInsights { previous: ResultsKpis | null; previousAgents: ResultsAgent[]; previousRange: { from: string; to: string } | null }
// The source moved helper uses stable bot identities, not mutable display names.
export interface AgentRow { agent: string; calls: number; appliedReported: number; applied: number; outConnected: number; outbound: number; loc: { any: number; asked: number } }
/** calls_overview (migration 0022): people funnel, end stages, timing and tries for the Results scope. */
export interface CallsFunnel { called: number; reached: number; spoke: number; stayed: number; engaged_reported: number; engaged: number; jobs_shown: number; applied_reported: number; applied: number; calls: number; connected_calls: number; spoke_calls: number }
export interface CallsStages { voicemail: number; no_words: number; opening: number; short_talk: number; talk: number; unread: number }
export interface CallsBreakdown { funnel: CallsFunnel; stages: CallsStages; hours: { hour: number; calls: number; connected: number; spoke: number }[]; weekdays: { dow: number; calls: number; connected: number; spoke: number }[]; tries: { k: number; people: number }[]; attempts: { k: number; people: number; reached: number }[]; agents: { agent_id: string; calls: number; connected: number; spoke: number; voicemail: number }[] }
export interface CallsOverview { now: CallsBreakdown; previous: CallsBreakdown | null; previousRange: { from: string; to: string } | null }
