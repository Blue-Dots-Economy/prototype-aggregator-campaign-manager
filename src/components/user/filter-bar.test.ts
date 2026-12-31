import { describe, expect, it } from "vitest";
import { filtersFromSearch, searchWithFilters } from "./UnifiedBluedots";
import { quickRange } from "./PeriodPicker";

describe("filters in the page link", () => {
  it("reads period, custom dates, joined through and area; drops bad values", () => {
    expect(filtersFromSearch("?period=custom&from=2026-12-01&to=2026-12-15&joined=qr&area=Ghaziabad")).toEqual({ time: "custom", custom: { from: "2026-12-01", to: "2026-12-15" }, source: "qr", area: "Ghaziabad" });
    expect(filtersFromSearch("?period=nonsense&joined=fax&area=Mars&from=12/01/2026")).toEqual({});
  });
  it("writes only what differs from the defaults and keeps other params", () => {
    expect(searchWithFilters("?tab=x", { time: "last_15_days", custom: { from: "", to: "" }, source: "all", area: "all" })).toBe("?tab=x");
    expect(searchWithFilters("?tab=x&period=today", { time: "custom", custom: { from: "2026-12-01", to: "2026-12-15" }, source: "self", area: "Lucknow" }))
      .toBe("?tab=x&period=custom&from=2026-12-01&to=2026-12-15&joined=self&area=Lucknow");
  });
  it("keeps the open tab, organisation and coordinator", () => {
    const f = { time: "last_15_days" as const, custom: { from: "", to: "" }, source: "all" as const, area: "all", tab: "top" as const, org: "o-1", coord: "c-1" };
    expect(searchWithFilters("?d=Ghaziabad", f)).toBe("?d=Ghaziabad&show=top&org=o-1&coord=c-1");
    expect(filtersFromSearch("?d=Ghaziabad&show=top&org=o-1&coord=c-1")).toEqual({ tab: "top", org: "o-1", coord: "c-1" });
    expect(Object.keys(filtersFromSearch(`?show=map&org=&coord=${"x".repeat(151)}`))).toEqual([]);
  });
  it("round-trips", () => {
    const f = { time: "this_month" as const, custom: { from: "", to: "" }, source: "voice" as const, area: "Ghaziabad" };
    expect(filtersFromSearch(searchWithFilters("", f))).toEqual({ time: "this_month", source: "voice", area: "Ghaziabad" });
  });
});

describe("quickRange", () => {
  it("last N days ends today and counts today", () => {
    expect(quickRange(7, "2026-12-31")).toEqual({ from: "2026-12-25", to: "2026-12-31" });
    expect(quickRange(30, "2026-03-01")).toEqual({ from: "2026-01-31", to: "2026-03-01" });
  });
});
