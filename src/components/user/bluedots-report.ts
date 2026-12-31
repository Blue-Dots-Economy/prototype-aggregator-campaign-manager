// The People & Jobs report: one Excel file with a summary sheet, one table per side, and the top jobs.
import type { RoleRow } from "@/lib/bluedots-records.model";
import { colName, type XCell, type XSheet } from "@/lib/xlsx";

/** A count, or a share kept as its two counts so the file holds the exact %. */
export type ReportValue = { n?: number; base?: number };
export type Measure = { label: string; help: string; pct?: boolean };
export type ReportSide = {
  /** Also the sheet name: "Jobs", "Job seekers". */ name: string;
  measures: Measure[]; total: ReportValue[]; /** Same order as measures; only the figures the page compares. */ before?: (number | undefined)[];
  /** Live right now, whatever the period. */ today: Measure & { n?: number };
  rows: { name: string; values: ReportValue[] }[];
};
export type ReportInput = {
  title: string; scope: string; period: string; /** "Organisation", "District"… */ level: string;
  /** What the report covers, in reading order. */ covers: [string, string][]; days: number | null; notes: string[];
  sides: ReportSide[]; top: { heading: string; rows: RoleRow[] }[];
  /** Set when the Find box hides rows. */ find?: string;
};

/** Under this many records a % says little. */
export const THIN = 30;

function valueCell(v: ReportValue | undefined, pct: boolean | undefined, total = false): XCell {
  if (v?.n === undefined || (pct && !v.base)) return { v: "–", s: total ? "totalDash" : "dash" };
  if (!pct) return { v: v.n, s: total ? "totalInt" : "int" };
  const share = v.n / v.base!;
  return { v: share, s: v.base! < THIN ? (total ? "totalThin" : "thin") : Math.round(share * 1000) < 500 ? (total ? "totalLow" : "low") : total ? "totalPct" : "pct" };
}
const lines = (text: string, width: number) => Math.max(1, Math.ceil(text.length / width));
const blank = (n: number, s?: XCell["s"]): XCell[] => Array.from({ length: n }, () => ({ s }));

const count = (n: number) => Math.round(n).toLocaleString("en-US");
const percent = (v: ReportValue) => `${((v.n! / v.base!) * 100).toFixed(1)}%`;

/** One side in a few words: who joined, the last count, the complete share and its weakest part. */
function inShort(side: ReportSide, days: number | null): string {
  const all = side.measures.map((m, i) => ({ ...m, v: side.total[i], before: side.before?.[i] }));
  const counts = all.filter((m) => !m.pct && m.v?.n !== undefined), shares = all.filter((m) => m.pct && m.v?.n !== undefined && (m.v.base ?? 0) >= THIN);
  const out: string[] = [], first = counts[0], last = counts.at(-1), whole = shares.at(-1);
  if (first) {
    // Only the joined count gets a change here: posts that closed since are missing from the earlier period.
    const change = days && first.before !== undefined ? first.v.n! - first.before : undefined, before = days === 1 ? "the day before" : `the ${days} days before`;
    out.push(`${first.label}: ${count(first.v.n!)}${change === undefined ? "" : change === 0 ? `, the same as ${before}` : `, ${count(Math.abs(change))} ${change > 0 ? "more" : "fewer"} than ${before}`}.`);
  }
  if (last && last !== first) out.push(`${last.label}: ${count(last.v.n!)}.`);
  if (whole) {
    const share = (m: typeof whole) => m.v.n! / m.v.base!, weakest = shares.slice(0, -1).sort((a, b) => share(a) - share(b))[0];
    out.push(`${whole.label}: ${percent(whole.v)}${weakest && share(weakest) < 1 ? `. Weakest part: ${weakest.label.toLowerCase()}, ${percent(weakest.v)}` : ""}.`);
  }
  return out.join(" ") || "No numbers for this period.";
}
const byVacancies = (rows: RoleRow[]) => [...rows].sort((a, b) => b.vacancies - a.vacancies || b.seekers - a.seekers || a.role.localeCompare(b.role));

export function buildReport(r: ReportInput): XSheet[] {
  const subtitle = `${r.scope} · ${r.period}`;

  const rows: XSheet["rows"] = [], merges: string[] = [];
  const add = (cells: XCell[], height?: number) => rows.push({ cells, height });
  // Nothing came before an open period such as "All time", so those two columns are left out.
  const width = r.days ? 5 : 3, end = colName(width - 1);
  const wide = (from: string) => merges.push(`${from}${rows.length}:${end}${rows.length}`);
  const section = (text: string) => { add([], 14); add([{ v: text, s: "section" }, ...blank(width - 1, "section")], 24); };
  add([{ v: `${r.title} report`, s: "title" }], 30);
  add([{ v: subtitle, s: "subtitle" }]);
  const facts = (list: [string, string][]) => { for (const [k, v] of list) { add([{ v: k, s: "bold" }, { v, s: "cell" }, ...blank(width - 2, "cell")], 4 + 16 * lines(v, r.days ? 115 : 85)); wide("B"); } };
  const open = byVacancies(r.top.at(-1)?.rows ?? [])[0];
  section("In short");
  facts([...r.sides.map((s): [string, string] => [s.name, inShort(s, r.days)]), ...(open ? [["Most needed job now", `${open.role}: ${count(open.vacancies)} ${open.vacancies === 1 ? "vacancy" : "vacancies"}, wanted by ${count(open.seekers)} job ${open.seekers === 1 ? "seeker" : "seekers"}.`] as [string, string]] : [])]);
  section("What this report covers");
  facts(r.covers);
  for (const side of r.sides) {
    section(side.name);
    const compare = (cells: XCell[]) => (r.days ? cells : []), none: XCell = { v: "–", s: "dash" };
    add([{ v: "Measure", s: "head" }, { v: "This period", s: "headNum" }, ...compare([{ v: `The ${r.days === 1 ? "day" : `${r.days} days`} before`, s: "headNum" }, { v: "Change", s: "headNum" }]), { v: "What it means", s: "headHelp" }], 22);
    const line = (m: Measure, now: ReportValue | undefined, before?: number) => {
      const at = rows.length + 1;
      const both: XCell[] = now?.n !== undefined && before !== undefined ? [{ v: before, s: "int" }, { v: now.n - before, f: `B${at}-C${at}`, s: "change" }] : [none, none];
      add([{ v: m.label, s: "bold" }, valueCell(now, m.pct), ...compare(both), { v: m.help, s: "help" }], 4 + 16 * lines(m.help, 78));
    };
    side.measures.forEach((m, i) => line(m, side.total[i], side.before?.[i]));
    line(side.today, side.today);
  }
  section("How to read this");
  for (const n of [...r.notes, `Shares under 50% are red. Shares worked out from fewer than ${THIN} records are in grey italics: treat them as thin.`]) { add([{ v: n, s: "note" }, ...blank(width - 1)], 16 * lines(n, r.days ? 150 : 115)); wide("A"); }

  const tables = r.sides.map((side): XSheet => {
    const head = 4, columns = side.measures.length + 1, last = head + side.rows.length;
    return {
      name: side.name, cols: [46, ...side.measures.map(() => 16)], landscape: true, headerRow: head,
      filter: side.rows.length ? `A${head}:${colName(columns - 1)}${last}` : undefined,
      rows: [
        { cells: [{ v: `${side.name} by ${r.level === "QR code" ? r.level : r.level.toLowerCase()}`, s: "title" }], height: 30 },
        { cells: [{ v: subtitle, s: "subtitle" }] }, { cells: [] },
        { cells: [{ v: r.level, s: "head" }, ...side.measures.map((m): XCell => ({ v: m.label, s: "headNum" }))], height: 36 },
        ...(side.rows.length ? side.rows.map((row) => ({ cells: [{ v: row.name, s: "cell" as const }, ...side.measures.map((m, i) => valueCell(row.values[i], m.pct))], height: 18 * lines(row.name, 46) }))
          : [{ cells: [{ v: r.find ? `Nothing matches "${r.find}".` : "Nothing to show for this period.", s: "note" as const }] }]),
        { cells: [{ v: r.find ? "Total (not only the matches)" : "Total", s: "total" }, ...side.measures.map((m, i) => valueCell(side.total[i], m.pct, true))], height: 20 },
      ],
    };
  });

  const top: XSheet = { name: "Top jobs", cols: [46, 16, 26], rows: [{ cells: [{ v: "Top jobs", s: "title" }], height: 30 }, { cells: [{ v: subtitle, s: "subtitle" }] }] };
  for (const t of r.top) {
    top.rows.push({ cells: [], height: 14 }, { cells: [{ v: t.heading, s: "section" }, ...blank(2, "section")], height: 24 },
      { cells: [{ v: "Job", s: "head" }, { v: "Vacancies", s: "headNum" }, { v: "Job seekers who want it", s: "headNum" }], height: 22 },
      ...(t.rows.length ? byVacancies(t.rows).map((x) => ({ cells: [{ v: x.role, s: "cell" as const }, { v: Math.round(x.vacancies), s: "int" as const }, { v: Math.round(x.seekers), s: "int" as const }], height: 18 * lines(x.role, 46) }))
        : [{ cells: [{ v: "None", s: "note" as const }] }]));
  }

  return [{ name: "Report", cols: r.days ? [30, 15, 18, 13, 76] : [30, 15, 76], rows, merges, landscape: true }, ...tables, top];
}
