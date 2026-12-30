// Pure maths behind My Blue Dots: comparison window, "needs attention" lists and CSV export.
import type { ArmCounts } from "@/lib/district-extras.model";

const DAY = 86_400_000;

/** The window of the same length just before [from, to) (open `to` = now). None for All time or spans over 366 days. */
export function previousWindow(from: string | null, to: string | null, now: number): { from: string; to: string; days: number } | null {
  if (!from) return null;
  const start = Date.parse(from), end = to ? Date.parse(to) : now;
  const span = end - start;
  if (!Number.isFinite(span) || span <= 0 || span > 366 * DAY) return null;
  return { from: new Date(start - span).toISOString(), to: new Date(start).toISOString(), days: Math.max(1, Math.ceil(span / DAY - 1e-9)) };
}

/** "+12 vs previous 15 days"; "No change …" at 0. */
export function deltaText(cur: number, prev: number, days: number): string {
  const d = cur - prev;
  const window = days === 1 ? "the day before" : `the ${days} days before`;
  return d === 0 ? `Same as ${window}` : `${Math.abs(d).toLocaleString("en-IN")} ${d > 0 ? "more" : "fewer"} than ${window}`;
}

/** RFC 4180 CSV: fields with a comma, quote or line break are quoted, quotes doubled. Formula-leading text is prefixed with ' so spreadsheets do not run it. */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    let s = String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map(r => r.map(cell).join(",")).join("\r\n");
}
