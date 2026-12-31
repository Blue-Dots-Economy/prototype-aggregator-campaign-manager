import { describe, expect, it } from "vitest";
import { emptyArm, type ArmCounts } from "@/lib/district-extras.model";
import { looksLikeId, rowShows, deltaText, previousWindow, reportRows, toCsv } from "./bluedots-metrics";

const NOW = Date.parse("2026-12-29T06:30:00Z");
const arm = (signedUp: number, live = 0, joined = 0): ArmCounts => { const a = emptyArm(); a.seekers.signedUp = signedUp; a.seekers.live = live; a.employers.joined = joined; return a; };

describe("previousWindow", () => {
  it("shifts a closed window back by its own length", () => {
    expect(previousWindow("2026-12-10T18:30:00Z", "2026-12-25T18:30:00Z", NOW)).toEqual({ from: "2026-11-25T18:30:00.000Z", to: "2026-12-10T18:30:00.000Z", days: 15 });
  });
  it("compares Today so far with the same hours yesterday", () => {
    // 12:00 IST on 29 Dec: midnight to noon, against midnight to noon on 28 Dec.
    const same = { from: "2026-12-27T18:30:00.000Z", to: "2026-12-28T06:30:00.000Z", days: 1 };
    expect(previousWindow("2026-12-28T18:30:00Z", null, NOW)).toEqual(same);
    // A custom period ending today ends now too.
    expect(previousWindow("2026-12-28T18:30:00Z", "2026-12-29T18:30:00Z", NOW)).toEqual(same);
  });
  it("counts a part day as a day, so Last 15 days says 15 all day", () => {
    // Last 15 days from 15 Dec (IST midnight), read at 09:00 IST on 29 Dec: 14 days and 9 hours have passed.
    expect(previousWindow("2026-12-14T18:30:00Z", null, Date.parse("2026-12-29T03:30:00Z"))!.days).toBe(15);
  });
  it("has no comparison for All time or over a year", () => {
    expect(previousWindow(null, null, NOW)).toBeNull();
    expect(previousWindow("2024-01-01T00:00:00Z", "2026-01-01T00:00:00Z", NOW)).toBeNull();
  });
});

describe("deltaText", () => {
  it("signs the change and names the window", () => {
    expect(deltaText(15, 3, 15)).toBe("12 more than the 15 days before");
    expect(deltaText(2, 1500, 1)).toBe("1,498 fewer than the day before");
    expect(deltaText(4, 4, 7)).toBe("Same as the 7 days before");
  });
});

describe("toCsv", () => {
  it("quotes commas, quotes and line breaks and defuses formulas", () => {
    expect(toCsv([["Name", "Live"], ['Shakti, "North"', 4], ["=HYPERLINK()", 0], ["two\nlines", 1]]))
      .toBe('Name,Live\r\n"Shakti, ""North""",4\r\n\'=HYPERLINK(),0\r\n"two\nlines",1');
  });
});

describe("reportRows", () => {
  it("filters first, then each table and each top-jobs list, blank line between", () => {
    const rows = reportRows({
      title: "My Blue Dots",
      filters: [["Area", "Ghaziabad"], ["Period", "Last 15 days"]],
      tables: [{ heading: "Jobs by organisation", rows: [["Organisation", "Vacancies"], ["Total", 7]] }],
      top: [{ heading: "Top jobs: new in last 15 days", rows: [{ role: "Tailor", vacancies: 40.4, seekers: 2.6, names: ["Tailor"] }] }],
    });
    expect(rows).toEqual([
      ["My Blue Dots"], ["Area", "Ghaziabad"], ["Period", "Last 15 days"], [],
      ["Jobs by organisation"], ["Organisation", "Vacancies"], ["Total", 7], [],
      ["Top jobs: new in last 15 days"], ["Job", "Vacancies", "Job seekers who want it"], ["Tailor", 40, 3],
    ]);
  });
  it("an empty top-jobs list says so", () => {
    expect(reportRows({ title: "T", filters: [], tables: [], top: [{ heading: "Top jobs: all open now", rows: [] }] }).slice(-1)).toEqual([["None"]]);
  });
});

describe("table rows per side", () => {
  const arm = (joined: number, signedUp: number) => { const a = emptyArm(); a.employers.joined = joined; a.seekers.signedUp = signedUp; return a; };
  it("keeps a coordinator with only job seekers in the Job seekers table", () => {
    expect(rowShows(arm(0, 5), "seeker", true)).toBe(true);
    expect(rowShows(arm(0, 5), "provider", true)).toBe(false);
    expect(rowShows(arm(2, 0), "provider", true)).toBe(true);
  });
  it("shows every listed row under Job seekers for all time, but not empty QR codes", () => {
    expect(rowShows(arm(0, 0), "seeker", false)).toBe(true);
    expect(rowShows(arm(0, 0), "seeker", false, true)).toBe(false);
    expect(rowShows(undefined, "provider", true)).toBe(true);
  });
  it("tells ids from names", () => {
    for (const id of ["0b54b9de-1c1f-4c0e-9a77-3a2f5f0f8f11", "org_7f3k2m9x8q1z5w4v"]) expect(looksLikeId(id)).toBe(true);
    for (const n of ["Samadhan", "Asha Foundation 2", "DistrictEmploymentOffice"]) expect(looksLikeId(n)).toBe(false);
  });
});
