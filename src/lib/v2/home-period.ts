import { PERIOD_LABEL, type PeriodKey } from "@/lib/period";

/** `?period=` for the Home, city and bot pages; custom is not offered there, yesterday is the default. */
export function periodSearch(raw: Record<string, unknown>): { period?: PeriodKey } {
  const p = raw.period;
  return typeof p === "string" && p !== "custom" && p in PERIOD_LABEL ? { period: p as PeriodKey } : {};
}
