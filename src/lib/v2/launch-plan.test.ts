import { describe, expect, it } from "vitest";
import { IST_PRESETS, batchNames, evaluateChecklist, formatIst, retryTimeline, splitIntoBatches, type ChecklistInput } from "./launch-plan";

// 2026-12-14 is a Monday. 09:00 IST = 03:30 UTC.
const MON_9_IST = new Date("2026-12-14T03:30:00Z");
const weekdays = { days: [1, 2, 3, 4, 5], startTime: "10:00", endTime: "13:00" };

describe("IST_PRESETS", () => {
  it("has the three agreed windows", () => {
    expect(IST_PRESETS.map((p) => `${p.label} ${p.start}-${p.end}`)).toEqual(["Morning 10:00-13:00", "Afternoon 14:00-18:00", "Evening 18:00-21:00"]);
  });
});

describe("splitIntoBatches", () => {
  it("splits in order and keeps the remainder in the last batch", () => {
    const rows = Array.from({ length: 250 }, (_, i) => i);
    const out = splitIntoBatches(rows, 100);
    expect(out.map((b) => b.length)).toEqual([100, 100, 50]);
    expect(out[2][0]).toBe(200);
  });
  it("names batches only when there is more than one", () => {
    expect(batchNames("KKB_Hindi_Day3", 1)).toEqual(["KKB_Hindi_Day3"]);
    expect(batchNames("KKB_Hindi_Day3", 2)).toEqual(["KKB_Hindi_Day3_B1of2", "KKB_Hindi_Day3_B2of2"]);
  });
});

describe("retryTimeline", () => {
  const labels = (s: typeof weekdays, retries: number, hrs: number, now = MON_9_IST) => retryTimeline(s, retries, hrs, now).map((a) => formatIst(a.at));

  it("starts at the next window and retries a day apart", () => {
    expect(labels(weekdays, 2, 24)).toEqual(["Mon 14 Dec, 10:00 IST", "Tue 15 Dec, 10:00 IST", "Wed 16 Dec, 10:00 IST"]);
  });
  it("moves a retry that falls outside the window to the next window start", () => {
    expect(labels(weekdays, 2, 2)).toEqual(["Mon 14 Dec, 10:00 IST", "Mon 14 Dec, 12:00 IST", "Tue 15 Dec, 10:00 IST"]);
  });
  it("skips days that are not selected", () => {
    const friday = new Date("2026-12-18T03:30:00Z");
    expect(labels(weekdays, 1, 24, friday)).toEqual(["Fri 18 Dec, 10:00 IST", "Mon 21 Dec, 10:00 IST"]);
  });
  it("starts now when now is inside the window", () => {
    const inside = new Date("2026-12-14T05:00:00Z"); // 10:30 IST
    expect(labels(weekdays, 0, 24, inside)).toEqual(["Mon 14 Dec, 10:30 IST"]);
  });
  it("returns nothing when no day is picked", () => {
    expect(retryTimeline({ ...weekdays, days: [] }, 2, 24, MON_9_IST)).toEqual([]);
  });
});

describe("evaluateChecklist", () => {
  const ok: ChecklistInput = {
    source: "upload", calledBeforeCount: 0, calledBeforeError: null, leaveOutRepeats: true,
    wrongLanguage: false, languageNote: null, invalidRows: 0, repeatsLeftOut: 0, missingCols: 0, proceedInvalid: false,
    lines: 5, batches: 1, available: 20, usageUnknown: false, cap: 20,
    startTime: "10:00", endTime: "13:00", days: [1], windowEnded: false,
  };
  const failing = (i: ChecklistInput) => evaluateChecklist(i).filter((c) => !c.ok).map((c) => c.id);

  it("passes a clean launch", () => {
    expect(evaluateChecklist(ok).map((c) => c.id)).toEqual(["repeats", "language", "removed", "lines", "start"]);
    expect(failing(ok)).toEqual([]);
  });
  it("fails when people called before are kept or could not be checked", () => {
    expect(failing({ ...ok, calledBeforeCount: 4, leaveOutRepeats: false })).toEqual(["repeats"]);
    expect(failing({ ...ok, calledBeforeCount: 4, leaveOutRepeats: true })).toEqual([]);
    expect(failing({ ...ok, calledBeforeError: "timeout" })).toEqual(["repeats"]);
  });
  it("does not check repeats for a master pick, which applies its own rest rule", () => {
    expect(failing({ ...ok, source: "pick", calledBeforeError: "n/a" })).toEqual([]);
  });
  it("fails a wrong-language bot", () => {
    expect(failing({ ...ok, wrongLanguage: true })).toEqual(["language"]);
  });
  it("fails missing columns or invalid rows not accepted", () => {
    expect(failing({ ...ok, missingCols: 1 })).toEqual(["removed"]);
    expect(failing({ ...ok, invalidRows: 3 })).toEqual(["removed"]);
    expect(failing({ ...ok, invalidRows: 3, proceedInvalid: true })).toEqual([]);
  });
  it("counts lines for every batch against free lines", () => {
    expect(failing({ ...ok, lines: 5, batches: 4 })).toEqual([]);
    expect(failing({ ...ok, lines: 5, batches: 5 })).toEqual(["lines"]);
    expect(failing({ ...ok, usageUnknown: true })).toEqual(["lines"]);
  });
  it("fails an ended window or an empty one", () => {
    expect(failing({ ...ok, windowEnded: true })).toEqual(["start"]);
    expect(failing({ ...ok, startTime: "13:00", endTime: "10:00" })).toEqual(["start"]);
    expect(failing({ ...ok, days: [] })).toEqual(["start"]);
  });
});
