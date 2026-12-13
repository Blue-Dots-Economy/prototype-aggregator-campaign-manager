import { describe, expect, it } from "vitest";
import { istDateKey, v2TimeRange } from "./bluedots-v2.model";

// 2026-12-12 10:00 IST
const readAt = Date.parse("2026-12-12T04:30:00.000Z");

describe("new V2 periods (IST)", () => {
  it("changes the IST date key at IST midnight rather than UTC or browser midnight", () => {
    expect(istDateKey(Date.parse("2026-12-02T18:29:59.999Z"))).toBe("2026-12-02");
    expect(istDateKey(Date.parse("2026-12-02T18:30:00.000Z"))).toBe("2026-12-03");
  });
  it("last 15 days = today and the 14 IST days before it, up to the read time", () => {
    expect(v2TimeRange("last_15_days", readAt)).toEqual({ from: "2026-11-27T18:30:00.000Z", to: "2026-12-12T04:30:00.000Z" });
  });
  it("month before last = the full IST calendar month two months back", () => {
    expect(v2TimeRange("month_before_last", readAt)).toEqual({ from: "2026-09-30T18:30:00.000Z", to: "2026-10-31T18:30:00.000Z" });
  });
  it("month before last crosses the year boundary", () => {
    expect(v2TimeRange("month_before_last", Date.parse("2027-01-15T04:30:00.000Z"))).toEqual({ from: "2026-10-31T18:30:00.000Z", to: "2026-11-30T18:30:00.000Z" });
  });
  it("custom range includes both end days in IST", () => {
    expect(v2TimeRange("custom:2026-12-01:2026-12-10", readAt)).toEqual({ from: "2026-11-30T18:30:00.000Z", to: "2026-12-10T18:30:00.000Z" });
  });
  it("custom single day", () => {
    expect(v2TimeRange("custom:2026-12-05:2026-12-05", readAt)).toEqual({ from: "2026-12-04T18:30:00.000Z", to: "2026-12-05T18:30:00.000Z" });
  });
  it("reversed custom range falls back to all time", () => {
    expect(v2TimeRange("custom:2026-12-10:2026-12-01", readAt)).toEqual({ from: null, to: null });
  });
  it("existing periods unchanged", () => {
    expect(v2TimeRange("last_month", readAt)).toEqual({ from: "2026-10-31T18:30:00.000Z", to: "2026-11-30T18:30:00.000Z" });
    expect(v2TimeRange("month:2026-11", readAt)).toEqual({ from: "2026-10-31T18:30:00.000Z", to: "2026-11-30T18:30:00.000Z" });
  });
});
