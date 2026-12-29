import { describe, expect, it } from "vitest";
import { emptyArm, type ArmCounts } from "@/lib/district-extras.model";
import { deltaText, previousWindow, toCsv, topLive, wentQuiet } from "./bluedots-metrics";

const NOW = Date.parse("2026-12-29T06:30:00Z");
const arm = (signedUp: number, live = 0, joined = 0): ArmCounts => { const a = emptyArm(); a.seekers.signedUp = signedUp; a.seekers.live = live; a.employers.joined = joined; return a; };

describe("previousWindow", () => {
  it("shifts a closed window back by its own length", () => {
    expect(previousWindow("2026-12-10T18:30:00Z", "2026-12-25T18:30:00Z", NOW)).toEqual({ from: "2026-11-25T18:30:00.000Z", to: "2026-12-10T18:30:00.000Z", days: 15 });
  });
  it("treats an open window as ending now", () => {
    const w = previousWindow("2026-12-28T18:30:00Z", null, NOW)!;
    expect(w.to).toBe("2026-12-28T18:30:00.000Z");
    expect(Date.parse(w.to) - Date.parse(w.from)).toBe(NOW - Date.parse("2026-12-28T18:30:00Z"));
    expect(w.days).toBe(1);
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
    expect(deltaText(15, 3, 15)).toBe("+12 vs previous 15 days");
    expect(deltaText(2, 1500, 1)).toBe("−1,498 vs previous day");
    expect(deltaText(4, 4, 7)).toBe("No change vs previous 7 days");
  });
});

describe("attention lists", () => {
  const rows = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }, { id: "d", name: "D" }];
  it("lists rows that went quiet, biggest drop first", () => {
    const cur = { a: arm(0), b: arm(0), c: arm(3) };
    const prev = { a: arm(2), b: arm(0, 0, 5), c: arm(9) };
    expect(wentQuiet(rows, cur, prev)).toEqual([{ id: "b", name: "B", before: 5 }, { id: "a", name: "A", before: 2 }]);
  });
  it("ranks top rows by live Blue Dots and skips zeros", () => {
    const cur = { a: arm(9, 2), b: arm(9, 7), c: arm(9, 2), d: arm(9, 0) };
    expect(topLive(rows, cur).map(r => r.id)).toEqual(["b", "a", "c"]);
  });
});

describe("toCsv", () => {
  it("quotes commas, quotes and line breaks and defuses formulas", () => {
    expect(toCsv([["Name", "Live"], ['Shakti, "North"', 4], ["=HYPERLINK()", 0], ["two\nlines", 1]]))
      .toBe('Name,Live\r\n"Shakti, ""North""",4\r\n\'=HYPERLINK(),0\r\n"two\nlines",1');
  });
});
