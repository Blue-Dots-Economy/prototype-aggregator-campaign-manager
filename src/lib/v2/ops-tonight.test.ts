import { describe, expect, it } from "vitest";
import { restRulesApplied, timeLeft } from "./ops-tonight";

describe("timeLeft", () => {
  const at = (iso: string) => Date.parse(iso);
  it("counts down to an IST clock time on the plan day", () => {
    expect(timeLeft("2026-12-15", "16:45", at("2026-12-15T14:30:00+05:30"))).toEqual({ passed: false, text: "2 h 15 m left" });
  });
  it("shows minutes only under an hour and seconds under a minute", () => {
    expect(timeLeft("2026-12-15", "16:45", at("2026-12-15T16:20:00+05:30")).text).toBe("25 m left");
    expect(timeLeft("2026-12-15", "16:45", at("2026-12-15T16:44:30+05:30")).text).toBe("30 s left");
  });
  it("says passed at and after the cut-off", () => {
    expect(timeLeft("2026-12-15", "16:45", at("2026-12-15T16:45:00+05:30"))).toEqual({ passed: true, text: "passed" });
    expect(timeLeft("2026-12-14", "20:00", at("2026-12-15T09:00:00+05:30")).passed).toBe(true);
  });
});

describe("restRulesApplied", () => {
  it("sums the rest-rule reasons across lists and ignores the rest", () => {
    const out = restRulesApplied([
      { leftOut: { "Not callable": 4, "Do not call": 1, share: 3, "Not reached tonight": 9 } },
      { leftOut: { "Not callable": 2, "On a recent Autopilot list": 5 } },
    ]);
    expect(out.total).toBe(12);
    expect(out.parts).toEqual([["Not callable", 6], ["On a recent Autopilot list", 5], ["Do not call", 1]]);
  });
  it("is zero with no lists", () => {
    expect(restRulesApplied([])).toEqual({ total: 0, parts: [] });
  });
});
