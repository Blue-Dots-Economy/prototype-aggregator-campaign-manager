import { AUTOPILOT_DEFAULTS } from "./model";

export type AutopilotStatus = "do_not_call" | "retired" | "not_interested" | "callback" | "resting" | "try_again" | "due" | "new";

export interface AutopilotHistoryCall {
  day: string;
  connected: boolean;
  dropReason?: string | null;
  callbackAt?: string | null;
  program?: string | null;
  direction?: string | null;
  isTest?: boolean;
}

export interface AutopilotContactStatus {
  status: AutopilotStatus;
  reason: string;
  nextDue: string | null;
  program: string | null;
  evenings: number;
  answeredEvenings: number;
  lastDay: string | null;
}

const CALLABLE = new Set<AutopilotStatus>(["callback", "try_again", "new", "due"]);
const NOT_INTERESTED = new Set(["said not looking", "already employed"]);

export function phoneKey(value: unknown): string | null {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length > 10) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length > 10) digits = digits.slice(1);
  digits = digits.slice(-10);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

export function addDays(day: string, amount: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function timestampDay(value: string): string | null {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

function after21(today: string): boolean {
  if (!today.includes("T")) return false;
  const date = new Date(today);
  if (!Number.isFinite(date.getTime())) return false;
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(date)) >= 21;
}

function drop(call: AutopilotHistoryCall | undefined): string {
  return String(call?.dropReason ?? "").trim().toLowerCase();
}

function result(
  status: AutopilotStatus,
  reason: string,
  history: AutopilotHistoryCall[],
  evenings: string[],
  answeredEvenings: number,
  nextDue: string | null = null,
): AutopilotContactStatus {
  const last = history.at(-1);
  return {
    status, reason, nextDue,
    program: last?.program ?? null,
    evenings: evenings.length,
    answeredEvenings,
    lastDay: last?.day ?? null,
  };
}

/** Pure first-match-wins status rules. History may contain unsorted outbound and inbound rows. */
export function statusOf(input: AutopilotHistoryCall[], today: string, dnc = false): AutopilotContactStatus {
  const todayDay = today.slice(0, 10);
  const history = input
    .filter((call) => !call.isTest && call.direction !== "inbound" && /^\d{4}-\d{2}-\d{2}$/.test(call.day))
    .sort((a, b) => a.day.localeCompare(b.day));
  if (dnc) return result("do_not_call", "On the do-not-call list", history, [], 0);

  const byDay = new Map<string, AutopilotHistoryCall[]>();
  for (const call of history) byDay.set(call.day, [...(byDay.get(call.day) ?? []), call]);
  const evenings = [...byDay.keys()].sort();
  const answeredEvenings = evenings.filter((day) => byDay.get(day)?.some((call) => call.connected)).length;
  const last = history.at(-1);
  if (!last) return result("new", "Never called", [], [], 0);

  if (history.some((call) => drop(call) === "wrong number")) {
    return result("retired", "Wrong number", history, evenings, answeredEvenings);
  }
  if (evenings.length >= AUTOPILOT_DEFAULTS.retireEvenings && answeredEvenings === 0) {
    return result("retired", "Five evenings without an answer", history, evenings, answeredEvenings);
  }

  const lastAnswered = [...history].reverse().find((call) => call.connected);
  if (lastAnswered && NOT_INTERESTED.has(drop(lastAnswered))) {
    const nextDue = addDays(lastAnswered.day, AUTOPILOT_DEFAULTS.notInterestedDays);
    if (daysBetween(lastAnswered.day, todayDay) < AUTOPILOT_DEFAULTS.notInterestedDays) {
      return result("not_interested", "Asked not to be called for 90 days", history, evenings, answeredEvenings, nextDue);
    }
  }

  const callbackDay = last.callbackAt ? timestampDay(last.callbackAt) : null;
  if (callbackDay || drop(last) === "asked to call later") {
    let nextDue = callbackDay ?? addDays(last.day, 1);
    if (!callbackDay && after21(today) && last.day === todayDay) nextDue = addDays(todayDay, 1);
    return result("callback", callbackDay ? "Callback requested" : "Asked to call later", history, evenings, answeredEvenings, nextDue);
  }

  const recent = [...evenings].reverse();
  const unanswered: string[] = [];
  for (const day of recent) {
    if (byDay.get(day)?.some((call) => call.connected)) break;
    unanswered.push(day);
  }
  if (unanswered.length >= AUTOPILOT_DEFAULTS.hardEvenings) {
    const chronological = [...unanswered].reverse();
    const thirdEvening = chronological[2]!;
    const nextDue = addDays(thirdEvening, AUTOPILOT_DEFAULTS.hardRest);
    if (last.day >= nextDue) return result("retired", "Still unanswered after the final try", history, evenings, answeredEvenings);
    if (daysBetween(thirdEvening, todayDay) < AUTOPILOT_DEFAULTS.hardRest) {
      return result("resting", "Hard to reach: resting for 60 days", history, evenings, answeredEvenings, nextDue);
    }
    return result("due", "One final try after 60 days", history, evenings, answeredEvenings, nextDue);
  }

  if (unanswered.length === 1 && last.day === addDays(todayDay, -1)) {
    return result("try_again", "Unanswered yesterday", history, evenings, answeredEvenings, todayDay);
  }
  const rest = last.program === "dkb" ? AUTOPILOT_DEFAULTS.restDaysEmployers : AUTOPILOT_DEFAULTS.restDays;
  const nextDue = addDays(last.day, rest);
  if (daysBetween(last.day, todayDay) < rest) {
    return result("resting", last.program === "dkb" ? "Employer seven-day rest" : "Fifteen-day rest", history, evenings, answeredEvenings, nextDue);
  }
  return result("due", "Rest is over", history, evenings, answeredEvenings, nextDue);
}

export function isCallable(status: AutopilotStatus | string): boolean {
  return CALLABLE.has(status as AutopilotStatus);
}
