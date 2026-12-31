// Pure helpers for the pilot Calendar page (/results/calendar). Date helpers copied from the
// bluedotsdashboard Calendar (plan/dates.ts); request helpers map campaign_requests rows to chips.
import { todayIst } from "./results-home";

/** Today's IST date as YYYY-MM-DD. */
export function istToday(now = new Date()): string {
  return todayIst(now.getTime());
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/** Last day of a YYYY-MM month as YYYY-MM-DD. */
export function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Days shown for a month: whole Mon–Sun weeks, padded with nulls outside the month. */
export function monthGrid(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday = 0
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let i = 1; i <= days; i++) cells.push(`${month}-${String(i).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** Phone agenda order: upcoming days first (soonest at the top), then past days (latest first). */
export function agendaOrder(days: string[], today: string): string[] {
  const sorted = [...days].sort();
  return [...sorted.filter((d) => d >= today), ...sorted.filter((d) => d < today).reverse()];
}

/** The fields of a listCampaignRequests row this page reads. */
export interface RequestRow {
  id: string;
  program: string;
  region: string | null;
  status: string;
  campaign_date: string | null;
  campaign_type: string | null;
  batch_name: string;
  agent_name: string | null;
  contact_count: number;
  batch_id: string | null;
  schedule: unknown;
}

/** A request's day as YYYY-MM-DD, or null when it has none (campaign_date is free text). */
export function requestDay(r: Pick<RequestRow, "campaign_date">): string | null {
  const d = r.campaign_date?.slice(0, 10) ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

/**
 * Which chip a request gets. Statuses written today are "pending" (submitCampaignRequest) and
 * whatever setCampaignRequestStatus is given ("approved"; "declined" goes with decline_reason).
 * Declined or rejected: hidden. Approved/launched/scheduled with a batch or schedule: scheduled.
 * Anything else, including unknown statuses: planned.
 */
export function requestKind(r: Pick<RequestRow, "status" | "batch_id" | "schedule">): "planned" | "scheduled" | null {
  const s = r.status.toLowerCase();
  if (s === "declined" || s === "rejected") return null;
  if ((s === "approved" || s === "launched" || s === "scheduled") && (r.batch_id || r.schedule)) return "scheduled";
  return "planned";
}

/** Start time ("HH:MM") from a request's schedule JSON, when it has one. */
export function startTime(schedule: unknown): string | null {
  const t = (schedule as { start_time?: unknown } | null)?.start_time;
  return typeof t === "string" && t ? t : null;
}

/** Pending requests on or before today, then pending requests with no day: soonest first. */
export function needsAttention<T extends RequestRow>(rows: T[], today: string): T[] {
  const pending = rows.filter((r) => r.status === "pending");
  const dated = pending.filter((r) => { const d = requestDay(r); return d !== null && d <= today; });
  dated.sort((a, b) => requestDay(a)!.localeCompare(requestDay(b)!));
  return [...dated, ...pending.filter((r) => requestDay(r) === null)];
}
