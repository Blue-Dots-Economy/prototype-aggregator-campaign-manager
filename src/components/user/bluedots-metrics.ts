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
  const window = days === 1 ? "previous day" : `previous ${days} days`;
  return d === 0 ? `No change vs ${window}` : `${d > 0 ? "+" : "−"}${Math.abs(d).toLocaleString("en-IN")} vs ${window}`;
}

/** People and MSMEs a row brought in the period. */
export const broughtIn = (c?: ArmCounts) => (c ? c.seekers.signedUp + c.employers.joined : 0);

export type Named = { id: string; name: string };
/** Rows that brought nobody this period but did in the previous window, most brought before first. */
export function wentQuiet(rows: Named[], cur: Record<string, ArmCounts>, prev: Record<string, ArmCounts>, limit = 5): (Named & { before: number })[] {
  return rows
    .map(r => ({ ...r, now: broughtIn(cur[r.id]), before: broughtIn(prev[r.id]) }))
    .filter(r => r.now === 0 && r.before > 0)
    .sort((a, b) => b.before - a.before || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ id, name, before }) => ({ id, name, before }));
}

/** Rows with the most live Blue Dots in the period (ties by name); rows with none are left out. */
export function topLive(rows: Named[], cur: Record<string, ArmCounts>, limit = 3): (Named & { live: number })[] {
  return rows
    .map(r => ({ ...r, live: cur[r.id]?.seekers.live ?? 0 }))
    .filter(r => r.live > 0)
    .sort((a, b) => b.live - a.live || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** RFC 4180 CSV: fields with a comma, quote or line break are quoted, quotes doubled. Formula-leading text is prefixed with ' so spreadsheets do not run it. */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    let s = String(v);
    if (typeof v === "string" && /^[=+\-@]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map(r => r.map(cell).join(",")).join("\r\n");
}
