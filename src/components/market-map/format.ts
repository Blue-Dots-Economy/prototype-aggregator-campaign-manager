import { fmtInt } from "./lib/logic";
export { fmtInt };

/** plural(1, "market") -> "1 market"; plural(2, "market") -> "2 markets". */
export const plural = (n: number, one: string) => `${fmtInt(n)} ${one}${n === 1 ? "" : "s"}`;

const IST = { timeZone: "Asia/Kolkata" } as const;
/** "12 Nov 2026, 5:59 pm" in IST. */
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { ...IST, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** "Data up to 4 Nov 2026.", from the newest live blue dot; warns once it is more than 2 days old. */
export function dataUpTo(newest: string | null, now = Date.now()): string {
  if (!newest) return "";
  const days = Math.floor((now - Date.parse(newest)) / 86_400_000);
  const base = `Data up to ${new Date(newest).toLocaleDateString("en-IN", { ...IST, day: "numeric", month: "short", year: "numeric" })}`;
  return days > 2 ? `${base}: nothing new for ${days} days, so the newest sign-ups and job posts may be missing.` : `${base}.`;
}
