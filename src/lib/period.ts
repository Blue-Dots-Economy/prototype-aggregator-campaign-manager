// Date ranges for the pilot pages' period bar. All dates are YYYY-MM-DD in IST; weeks start Monday.

export type PeriodKey = "today" | "yesterday" | "this_week" | "last_week" | "last_30_days" | "this_month" | "last_month" | "custom";

export const PERIOD_LABEL: Record<PeriodKey, string> = {
  today: "Today",
  yesterday: "Yesterday",
  this_week: "This week",
  last_week: "Last week",
  last_30_days: "Last 30 days",
  this_month: "This month",
  last_month: "Last month",
  custom: "Custom",
};

export interface PeriodRange { from: string; to: string; prevFrom: string; prevTo: string; label: string }

const DAY = 86_400_000;
const IST_MS = 330 * 60_000;

// Dates are handled as UTC midnights of the IST calendar day.
const istDay = (d: Date) => {
  const local = new Date(d.getTime() + IST_MS);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
};
const key = (t: number) => new Date(t).toISOString().slice(0, 10);
const parse = (s: string) => Date.parse(`${s}T00:00:00Z`);
const addDays = (t: number, n: number) => t + n * DAY;
const monthStart = (t: number, offset = 0) => {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1);
};

function range(from: number, to: number, prevFrom: number, prevTo: number, label: string): PeriodRange {
  return { from: key(from), to: key(to), prevFrom: key(prevFrom), prevTo: key(prevTo), label };
}

/** The same length, ending the day before `from`. */
function before(from: number, to: number, label: string): PeriodRange {
  const len = Math.round((to - from) / DAY);
  return range(from, to, addDays(from, -len - 1), addDays(from, -1), label);
}

export function periodRange(k: PeriodKey, now: Date, custom?: { from: string; to: string }): PeriodRange {
  const today = istDay(now);
  const label = PERIOD_LABEL[k];
  const weekday = (new Date(today).getUTCDay() + 6) % 7; // 0 = Monday
  const monday = addDays(today, -weekday);
  switch (k) {
    case "today":
      return before(today, today, label);
    case "yesterday":
      return before(addDays(today, -1), addDays(today, -1), label);
    case "this_week":
      return range(monday, today, addDays(monday, -7), addDays(today, -7), label);
    case "last_week":
      return range(addDays(monday, -7), addDays(monday, -1), addDays(monday, -14), addDays(monday, -8), label);
    case "last_30_days":
      return before(addDays(today, -29), today, label);
    case "this_month": {
      const start = monthStart(today);
      const prevStart = monthStart(today, -1);
      const prevEnd = Math.min(addDays(prevStart, Math.round((today - start) / DAY)), addDays(start, -1));
      return range(start, today, prevStart, prevEnd, label);
    }
    case "last_month":
      return before(monthStart(today, -1), addDays(monthStart(today), -1), label);
    case "custom": {
      const from = custom ? parse(custom.from) : today;
      const to = custom ? parse(custom.to) : today;
      return before(Math.min(from, to), Math.max(from, to), label);
    }
  }
}
