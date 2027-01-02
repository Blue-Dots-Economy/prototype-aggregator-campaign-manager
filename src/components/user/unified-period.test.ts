import { describe, expect, it } from "vitest";
import { customLabel, customRange, filtersFromSearch } from "./UnifiedBluedots";

describe("custom period (By organisation)", () => {
  it("covers whole IST days and swaps dates typed the wrong way round", () => {
    const right = { from: "2026-12-01T00:00:00+05:30", to: "2026-12-06T00:00:00+05:30" };
    const want = { from: new Date(right.from).toISOString(), to: new Date(right.to).toISOString() };
    expect(customRange("2026-12-01", "2026-12-05")).toEqual(want);
    expect(customRange("2026-12-05", "2026-12-01")).toEqual(want);
    expect(customRange("2026-12-01", "")).toEqual({ from: want.from, to: null });
  });
  it("labels a custom period in en-IN style", () => {
    expect(customLabel("2026-12-05", "2026-12-01")).toBe("1 Dec to 5 Dec 2026");
    expect(customLabel("2026-12-01", "")).toBe("from 1 Dec 2026");
    expect(customLabel("", "2026-12-05")).toBe("until 5 Dec 2026");
    expect(customLabel("", "")).toBe("All time");
  });
});

describe("custom dates from a link", () => {
  it("drops days that do not exist or are in the future", () => {
    expect(filtersFromSearch("?period=custom&from=2026-02-31&to=2026-03-05").custom).toBeUndefined();
    expect(filtersFromSearch("?period=custom&from=2026-13-01&to=2026-12-31").custom).toBeUndefined();
    expect(filtersFromSearch("?period=custom&from=2026-01-01&to=2999-01-01").custom).toBeUndefined();
    expect(filtersFromSearch("?period=custom&from=2026-03-01&to=2026-03-05").custom).toEqual({ from: "2026-03-01", to: "2026-03-05" });
    // A custom period left with no usable dates falls back to the default period, not All time.
    expect(filtersFromSearch("?period=custom&from=2026-01-01&to=2999-01-01").time).toBeUndefined();
    expect(filtersFromSearch("?period=custom&from=2026-03-01&to=2026-03-05").time).toBe("custom");
  });
});
