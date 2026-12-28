import { describe, expect, it } from "vitest";
import { customLabel, customRange } from "./UnifiedBluedots";

describe("custom period (By organisation)", () => {
  it("covers whole IST days and swaps dates typed the wrong way round", () => {
    const right = { from: "2026-12-01T00:00:00+05:30", to: "2026-12-06T00:00:00+05:30" };
    const want = { from: new Date(right.from).toISOString(), to: new Date(right.to).toISOString() };
    expect(customRange("2026-12-01", "2026-12-05")).toEqual(want);
    expect(customRange("2026-12-05", "2026-12-01")).toEqual(want);
    expect(customRange("2026-12-01", "")).toEqual({ from: want.from, to: null });
  });
  it("labels the period like the By area view", () => {
    expect(customLabel("2026-12-05", "2026-12-01")).toBe("1 Dec to 5 Dec 2026");
    expect(customLabel("2026-12-01", "")).toBe("from 1 Dec 2026");
    expect(customLabel("", "2026-12-05")).toBe("until 5 Dec 2026");
    expect(customLabel("", "")).toBe("All time");
  });
});
