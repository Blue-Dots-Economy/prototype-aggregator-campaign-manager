// Pilot Campaigns pages (/results/campaigns): one row per campaign at any stage, merged from the
// campaign requests (planned / approved / declined), live Raya batches and the finished campaign
// list. Pure helpers only, so the stage and tab model is tested without the app.
import type { CampaignListItem } from "@/lib/snapshot.functions";
import type { LiveBatch } from "@/lib/raya-live.functions";
import { format } from "date-fns";
import { humanizeCampaignType } from "@/lib/campaign-name";
import { todayIst } from "@/lib/results-home";

export type Stage = "planned" | "scheduled" | "running" | "finished" | "declined";

export const STAGE_LABEL: Record<Stage, string> = {
  planned: "Planned",
  scheduled: "Scheduled",
  running: "Running",
  finished: "Finished",
  declined: "Declined",
};

export const TABS = [
  ["planned", "Planned"],
  ["scheduled", "Scheduled"],
  ["running", "Running"],
  ["finished", "Finished"],
  ["all", "All"],
] as const;
export type Tab = (typeof TABS)[number][0];

/** The campaign_requests columns these pages read (listCampaignRequests selects more). */
export interface RequestRow {
  id: string;
  created_at: string;
  updated_at: string;
  program: string;
  agent_name: string | null;
  batch_name: string;
  campaign_day: string | null;
  campaign_date: string | null;
  campaign_type: string | null;
  region: string | null;
  language: string | null;
  city_campaign: string | null;
  channel: string | null;
  cohort_intent: string | null;
  contact_count: number;
  schedule: unknown;
  concurrency: number | null;
  max_retries: number | null;
  retry_after_hrs: number | null;
  requested_by: string | null;
  status: string;
  batch_id: string | null;
  decline_reason: string | null;
  note: string | null;
}

export interface CampaignRow {
  key: string;
  stage: Stage;
  name: string;
  /** Line under the name: the agent, else who asked for it. */
  sub: string | null;
  campaignType: string | null;
  region: string | null;
  language: string | null;
  /** YYYY-MM-DD */
  day: string | null;
  contacts: number | null;
  /** Finished: rows uploaded (dialled or not). Live: calls dialled. */
  calls: number | null;
  connected: number | null;
  lastActivity: string | null;
  request: RequestRow | null;
  result: CampaignListItem | null;
  live: LiveBatch | null;
}

// Same set as the Campaigns page's LiveBatchesSection.
export const RUNNING_STATUSES = new Set(["running", "in_progress", "in progress", "processing", "active", "live", "started"]);

// Region is part of a finished campaign's identity: two cities can run the same type on the same day.
const resultKey = (type: string, date: string | null, region: string | null) => `${type}|${date ?? ""}|${region ?? ""}`;
// Timestamps are UTC; the day people mean is the IST day (00:00-05:29 IST is still "yesterday" in UTC).
const dayOf = (iso: string | null) => {
  if (!iso) return null;
  const t = iso.length > 10 ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? todayIst(t) : iso.slice(0, 10);
};

/** The finished row a request belongs to: same region, else a mixed-region day, else (request without a region) any region. */
function findFinished(finished: Map<string, CampaignRow>, q: RequestRow): CampaignRow | undefined {
  const type = q.campaign_type ?? "";
  const hit = finished.get(resultKey(type, q.campaign_date, q.region || null)) ?? finished.get(resultKey(type, q.campaign_date, null));
  if (hit || q.region) return hit;
  return [...finished.values()].find((r) => !r.request && r.campaignType === type && r.day === q.campaign_date);
}

function fromRequest(q: RequestRow, stage: Stage, live: LiveBatch | null): CampaignRow {
  return {
    key: `q:${q.id}`,
    stage,
    name: q.batch_name || humanizeCampaignType(q.campaign_type),
    sub: q.agent_name ?? q.requested_by,
    campaignType: q.campaign_type,
    region: q.region,
    language: q.language,
    day: q.campaign_date,
    contacts: q.contact_count,
    calls: live ? live.dialed : null,
    connected: live ? live.pickedUp : null,
    lastActivity: live?.startedAt ?? q.updated_at ?? q.created_at,
    request: q,
    result: null,
    live,
  };
}

/**
 * Finished = a row in the campaign list (it has results). Planned = a pending request. Scheduled =
 * an approved request not yet in the results and not running in Raya. Running = a live Raya batch
 * in a running status. Declined requests only show under All.
 */
export function mergeCampaigns(results: CampaignListItem[], requests: RequestRow[], live: LiveBatch[]): CampaignRow[] {
  const rows: CampaignRow[] = [];
  const finished = new Map<string, CampaignRow>();
  for (const r of results) {
    const row: CampaignRow = {
      key: `r:${resultKey(r.campaignType, r.campaignDate, r.region)}`,
      stage: "finished",
      name: humanizeCampaignType(r.campaignType),
      sub: r.region,
      campaignType: r.campaignType,
      region: r.region,
      language: r.language,
      day: r.campaignDate,
      contacts: null,
      calls: r.totalCalls,
      connected: r.answered,
      lastActivity: r.campaignDate,
      request: null,
      result: r,
      live: null,
    };
    finished.set(resultKey(r.campaignType, r.campaignDate, r.region), row);
    rows.push(row);
  }
  const liveById = new Map(live.map((b) => [b.batchId, b]));
  const usedBatches = new Set<string>();
  for (const q of requests) {
    if (q.status === "pending") { rows.push(fromRequest(q, "planned", null)); continue; }
    if (q.status === "declined" || q.status === "rejected") { rows.push(fromRequest(q, "declined", null)); continue; }
    if (q.batch_id) usedBatches.add(q.batch_id);
    const done = q.campaign_type ? findFinished(finished, q) : undefined;
    const b = q.batch_id ? liveById.get(q.batch_id) ?? null : null;
    if (done) {
      const first = !done.request;
      if (first) {
        done.request = q;
        done.contacts = q.contact_count;
        done.sub = q.agent_name ?? done.sub;
        // Rows sync while the batch still calls: the counts so far are not final.
        if (b && RUNNING_STATUSES.has(b.status)) { done.stage = "running"; done.live = b; }
      }
      // The day has run: a second approved request for it is not "scheduled", unless its batch is calling right now.
      if (first || !b || !RUNNING_STATUSES.has(b.status)) continue;
    }
    rows.push(fromRequest(q, b && RUNNING_STATUSES.has(b.status) ? "running" : "scheduled", b));
  }
  for (const b of live) {
    if (usedBatches.has(b.batchId) || !RUNNING_STATUSES.has(b.status)) continue;
    rows.push({
      key: `b:${b.batchId}`,
      stage: "running",
      name: b.batchName,
      sub: b.agentName,
      campaignType: null,
      region: null,
      language: null,
      day: dayOf(b.startedAt ?? b.createdAt),
      contacts: b.total || null,
      calls: b.dialed,
      connected: b.pickedUp,
      lastActivity: b.startedAt ?? b.createdAt,
      request: null,
      result: null,
      live: b,
    });
  }
  return sortByActivity(rows);
}

/** Newest activity first; rows without a date last. */
export function sortByActivity(rows: CampaignRow[]): CampaignRow[] {
  return rows.slice().sort((a, b) => (b.lastActivity ?? "").localeCompare(a.lastActivity ?? ""));
}

export function countTabs(rows: CampaignRow[]): Record<Tab, number> {
  const counts: Record<Tab, number> = { planned: 0, scheduled: 0, running: 0, finished: 0, all: rows.length };
  for (const r of rows) if (r.stage !== "declined") counts[r.stage] += 1;
  return counts;
}

export function filterRows(rows: CampaignRow[], tab: Tab, query: string): CampaignRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => {
    if (tab !== "all" && r.stage !== tab) return false;
    if (!q) return true;
    return [r.name, r.campaignType, r.sub, r.region, r.request?.agent_name, r.request?.requested_by, r.live?.agentName]
      .some((s) => s?.toLowerCase().includes(q));
  });
}

/** The $campaign param for a row: the campaign_type, as on /campaigns/$campaign. */
export function campaignParam(r: CampaignRow): string {
  return r.campaignType ?? r.request?.batch_name ?? r.live?.batchName ?? r.name;
}

/** The row a /results/campaigns/$campaign?date= link means: the exact row when the link names it, else same day (finished first), else the newest. A region never opens another city's row. */
export function findCampaign(rows: CampaignRow[], campaign: string, date?: string, region?: string, key?: string): CampaignRow | undefined {
  const named = sortByActivity(rows).filter((r) => campaignParam(r) === campaign);
  const exact = key ? named.find((r) => r.key === key) : undefined;
  if (exact) return exact;
  const matches = region ? named.filter((r) => r.region === region || !r.region) : named;
  const sameDay = date ? matches.filter((r) => r.day === date) : [];
  const own = sameDay.filter((r) => r.region === region);
  const pick = own.length ? own : sameDay;
  return pick.find((r) => r.result) ?? pick[0] ?? matches[0];
}

export interface FunnelStep {
  label: string;
  value: number | null;
  /** Lost since the step before; null on the first step or when either is unknown. */
  lost: number | null;
  lostShare: number | null;
}

/** Steps with what each lost against the one before, and the biggest drop (as bluedotsdashboard's peopleFunnel). */
export function funnel(input: { label: string; value: number | null }[]) {
  const steps: FunnelStep[] = input.map((s, i) => {
    const before = i === 0 ? null : input[i - 1].value;
    if (s.value === null || before === null) return { ...s, lost: null, lostShare: null };
    const lost = Math.max(0, before - s.value);
    return { ...s, lost, lostShare: before > 0 ? lost / before : null };
  });
  const biggest = steps
    .filter((s) => s.lostShare !== null && (s.lost ?? 0) > 0)
    .reduce<FunnelStep | null>((m, s) => (!m || (s.lost ?? 0) > (m.lost ?? 0) ? s : m), null);
  return { steps, biggest };
}

/** Per-day stacked bars: answered vs unanswered calls. */
export function callsPerDay(perDay: { date?: string; day?: string; rows: number; answered: number }[]) {
  const byDate = new Map<string, { date: string; Answered: number; Unanswered: number }>();
  for (const r of perDay) {
    const date = r.date || r.day;
    if (!date) continue;
    const d = byDate.get(date) ?? { date, Answered: 0, Unanswered: 0 };
    d.Answered += r.answered || 0;
    d.Unanswered += Math.max(0, (r.rows || 0) - (r.answered || 0));
    byDate.set(date, d);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** "Mon, Tue · 10:00–18:00 Asia/Kolkata", as the Campaigns page shows a batch schedule. */
export function formatSchedule(s: unknown): string {
  if (!s || typeof s !== "object") return "—";
  const o = s as { days?: unknown; start_time?: string; end_time?: string; timezone?: string };
  const names = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const days = Array.isArray(o.days) ? o.days.map((d: number) => names[d] ?? d).join(", ") : "";
  return `${days || "—"} · ${o.start_time ?? "?"}–${o.end_time ?? "?"} ${o.timezone ?? ""}`.trim();
}

export const fmtInt = (n: number | null | undefined) => (n == null ? "—" : Math.round(n).toLocaleString("en-IN"));
export const fmtPct = (n: number, d: number | null | undefined) => (d ? `${((n / d) * 100).toFixed(1)}%` : "—");

/** "Dec 10, 2026" from YYYY-MM-DD or an ISO time; "—" when missing. */
export function fmtDay(s: string | null | undefined): string {
  if (!s) return "—";
  const [y, m, d] = (dayOf(s) ?? "").split("-").map(Number);
  return y && m && d ? format(new Date(y, m - 1, d), "MMM d, yyyy") : "—";
}
