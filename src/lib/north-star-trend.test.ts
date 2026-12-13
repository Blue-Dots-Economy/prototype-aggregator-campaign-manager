import { describe, expect, it } from "vitest";
import { pct, pooledTotals } from "@/components/metrics/NorthStarTrend";

describe("North Star trend rates", () => {
  it("returns null instead of a false zero when the denominator is zero", () => {
    expect(pct(0, 0)).toBeNull();
    expect(pct(5, 0)).toBeNull();
  });

  it("preserves a genuine zero rate and rounds valid rates", () => {
    expect(pct(0, 10)).toBe(0);
    expect(pct(1, 3)).toBe(33.3);
  });

  it("excludes both numerator and denominator for a zero-denominator run", () => {
    expect(pooledTotals([
      { answered: 10, high_intent: 0, converted: 5 },
      { answered: 10, high_intent: 4, converted: 2 },
    ], "highintent_to_app")).toEqual({ num: 2, den: 4 });
  });
});
