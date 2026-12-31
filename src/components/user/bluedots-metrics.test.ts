import { describe, expect, it } from "vitest";
import { emptyArm, type ArmCounts } from "@/lib/district-extras.model";
import { deltaText, previousWindow, toCsv } from "./bluedots-metrics";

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
