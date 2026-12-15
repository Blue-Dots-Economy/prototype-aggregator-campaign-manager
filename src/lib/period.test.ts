import { describe, expect, it } from "vitest";
import { periodRange } from "./period";

// 2026-12-15 is a Tuesday.
const now = new Date("2026-12-15T10:00:00+05:30");

describe("periodRange", () => {
  it("today compares with yesterday", () => {
    expect(periodRange("today", now)).toMatchObject({ from: "2026-12-15", to: "2026-12-15", prevFrom: "2026-12-14", prevTo: "2026-12-14" });
  });
  it("this week runs Monday to today and compares with the same days last week", () => {
    expect(periodRange("this_week", now)).toMatchObject({ from: "2026-12-14", to: "2026-12-15", prevFrom: "2026-12-07", prevTo: "2026-12-08" });
  });
  it("last week is Monday to Sunday", () => {
    expect(periodRange("last_week", now)).toMatchObject({ from: "2026-12-07", to: "2026-12-13", prevFrom: "2026-11-30", prevTo: "2026-12-06" });
  });
  it("this month compares with the same days of last month", () => {
    expect(periodRange("this_month", now)).toMatchObject({ from: "2026-12-01", to: "2026-12-15", prevFrom: "2026-11-01", prevTo: "2026-11-15" });
  });
  it("last month compares with the same number of days just before", () => {
    expect(periodRange("last_month", now)).toMatchObject({ from: "2026-11-01", to: "2026-11-30", prevFrom: "2026-10-02", prevTo: "2026-10-31" });
  });
  it("last 30 days ends today and compares with the 30 days before", () => {
    expect(periodRange("last_30_days", now)).toEqual({ from: "2026-11-16", to: "2026-12-15", prevFrom: "2026-10-17", prevTo: "2026-11-15", label: "Last 30 days" });
  });
  it("custom compares with the same length just before", () => {
    expect(periodRange("custom", now, { from: "2026-12-10", to: "2026-12-12" })).toMatchObject({ prevFrom: "2026-12-07", prevTo: "2026-12-09" });
  });
  it("uses the IST date late at night UTC", () => {
    expect(periodRange("today", new Date("2026-12-14T20:00:00Z")).from).toBe("2026-12-15");
  });
});
