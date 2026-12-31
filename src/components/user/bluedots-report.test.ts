import { describe, expect, it } from "vitest";
import { colName, xlsxFiles, type XSheet } from "@/lib/xlsx";
import { buildReport, recordsSheet, type ReportInput } from "./bluedots-report";

const input: ReportInput = {
  title: "People & Jobs", scope: "All UP", period: "17 Dec 2026 to 31 Dec 2026", level: "Organisation", covers: [["Area", "All UP"]], days: 15, notes: [],
  sides: [{
    name: "Jobs", measures: [{ label: "Job posts", help: "Posts made" }, { label: "Got interest", help: "Share with interest", pct: true }],
    total: [{ n: 1200 }, { n: 1, base: 3 }], before: [1000, undefined], also: [{ label: "Vacancies open today", help: "Open now", n: 50 }],
    rows: [{ name: "=A&B <Trust>", values: [{ n: 100 }, { n: 40, base: 100 }] }, { name: "Small", values: [{ n: 4 }, { n: 1, base: 4 }] }, { name: "None", values: [{}, { n: 0, base: 0 }] }],
  }],
  top: [{ role: "Helper", vacancies: 2, msmes: 1, seekers: 1 }, { role: "Tailor", vacancies: 9, msmes: 3, seekers: 1 }] as ReportInput["top"],
};
const sheet = (name: string, over: Partial<ReportInput> = {}) => buildReport({ ...input, ...over }).find((s) => s.name === name) as XSheet;
const row = (s: XSheet, first: string) => s.rows.find((r) => r.cells[0]?.v === first)!.cells;

describe("People & Jobs report", () => {
  it("has a summary, a table per side and the top jobs", () => {
    expect(buildReport(input).map((s) => s.name)).toEqual(["Report", "Jobs", "Top jobs"]);
  });
  it("opens with the main numbers in words, leaving out thin shares", () => {
    const s = sheet("Report");
    expect(row(s, "Jobs")[1].v).toBe("Job posts: 1,200, 200 more than the 15 days before.");
    expect(row(s, "Most needed job")[1].v).toBe("Tailor: 9 vacancies, wanted by 1 job seeker.");
    const side = { ...input.sides[0], measures: [...input.sides[0].measures, { label: "Complete", help: "", pct: true }], total: [{ n: 1000 }, { n: 60, base: 100 }, { n: 25, base: 100 }] };
    expect(row(sheet("Report", { sides: [side] }), "Jobs")[1].v).toBe("Job posts: 1,000, the same as the 15 days before. Complete: 25.0%. Weakest part: got interest, 60.0%.");
  });
  it("compares with the days before by formula, and only where both numbers exist", () => {
    const s = sheet("Report"), at = s.rows.findIndex((r) => r.cells[0]?.v === "Job posts") + 1;
    expect(row(s, "Job posts").slice(1, 4)).toEqual([{ v: 1200, s: "int" }, { v: 1000, s: "int" }, { v: 200, f: `B${at}-C${at}`, s: "change" }]);
    expect(row(s, "Got interest")[3].v).toBeUndefined();
    const open = sheet("Report", { days: null });
    expect(row(open, "Job posts").map((c) => c.v)).toEqual(["Job posts", 1200, "Posts made"]);
    expect(open.cols).toHaveLength(3);
    expect(open.merges!.every((m) => /:C\d+$/.test(m))).toBe(true);
  });
  it("says which two counts a share comes from, and groups big numbers like the page", () => {
    expect(row(sheet("Report"), "Got interest")[4].v).toBe("Share with interest 1 of 3.");
    const side = { ...input.sides[0], total: [{ n: 1234567 }, {}], before: undefined };
    expect(row(sheet("Report", { sides: [side] }), "Jobs")[1].v).toBe("Job posts: 12,34,567.");
  });
  it("keeps shares exact, marks low and thin ones, and never shows 0% of nothing", () => {
    const s = sheet("Jobs");
    expect(row(s, "=A&B <Trust>")[2]).toEqual({ v: 0.4, s: "low" });
    expect(row(s, "Small")[2]).toEqual({ v: 0.25, s: "thin" });
    expect(row(s, "Total")[2].s).toBe("totalThin");
    expect(row(s, "None").slice(1).map((c) => c.s)).toEqual(["dash", "dash"]);
  });
  it("keeps the Total last and out of the filter", () => {
    const s = sheet("Jobs");
    expect(s.rows.at(-1)!.cells[0].v).toBe("Total");
    expect(s.filter).toBe(`A4:C${s.rows.length - 1}`);
    const none = sheet("Jobs", { find: "zzz", sides: [{ ...input.sides[0], rows: [] }] });
    expect(none.filter).toBeUndefined();
    expect(none.rows.slice(-2).map((r) => r.cells[0].v)).toEqual(['Nothing matches "zzz".', "Total (not only the matches)"]);
  });
  it("lists the job with the most vacancies first", () => {
    const names = sheet("Top jobs").rows.map((r) => r.cells[0]?.v);
    expect(names.indexOf("Tailor")).toBeLessThan(names.indexOf("Helper"));
    expect(row(sheet("Top jobs"), "Tailor").map((c) => c.v)).toEqual(["Tailor", 9, 3, 1, 8]);
  });
});

describe("xlsx", () => {
  it("names columns past Z", () => expect([0, 25, 26, 52].map(colName)).toEqual(["A", "Z", "AA", "BA"]));
  it("writes names as escaped text, never as formulas", () => {
    const files = xlsxFiles(buildReport(input)), jobs = files["xl/worksheets/sheet2.xml"];
    expect(jobs).toContain('t="inlineStr"><is><t xml:space="preserve">=A&amp;B &lt;Trust&gt;</t>');
    expect(jobs).not.toContain("<f>");
  });
});

describe("recordsSheet", () => {
  it("one sheet: title, what it covers, a header and one row per record", () => {
    const [s] = recordsSheet("Have no live job / today: every single MSME", "Total · All UP", ["MSME", "Live posts"], [{ MSME: "=1+1", "Live posts": 0 }]);
    expect(s.name.length).toBeLessThanOrEqual(31);
    expect(s.name).not.toMatch(/[[\]:*?/\\]/);
    expect(s.rows.slice(3).map((r) => r.cells.map((c) => c.v))).toEqual([["MSME", "Live posts"], ["=1+1", 0]]);
    expect(xlsxFiles([s])["xl/worksheets/sheet1.xml"]).not.toContain("<f>");
  });
});
