import { PERIOD_LABEL, type PeriodKey } from "@/lib/period";
import { CITIES, type CitySlug } from "@/lib/v2/city-rollup";

/** `?period=` for the Home, city and bot pages; custom is not offered there, yesterday is the default. */
export function periodSearch(raw: Record<string, unknown>): { period?: PeriodKey } {
  const p = raw.period;
  return typeof p === "string" && p !== "custom" && p in PERIOD_LABEL ? { period: p as PeriodKey } : {};
}

/** `?period=` and `?city=` for Home; an unknown city means all cities. */
export function homeSearch(raw: Record<string, unknown>): { period?: PeriodKey; city?: CitySlug } {
  const c = raw.city;
  const city = typeof c === "string" && Object.prototype.hasOwnProperty.call(CITIES, c) ? (c as CitySlug) : undefined;
  return { ...periodSearch(raw), ...(city ? { city } : {}) };
}
