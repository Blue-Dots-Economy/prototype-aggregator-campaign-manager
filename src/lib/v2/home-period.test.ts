import { describe, expect, it } from "vitest";
import { homeSearch, periodSearch } from "./home-period";

describe("homeSearch", () => {
  it("keeps a known period and city", () => {
    expect(homeSearch({ period: "last_30_days", city: "ghaziabad" })).toEqual({ period: "last_30_days", city: "ghaziabad" });
    expect(homeSearch({ city: "hubli-dharwad" })).toEqual({ city: "hubli-dharwad" });
  });
  it("drops unknown or non-text cities", () => {
    expect(homeSearch({ city: "delhi" })).toEqual({});
    expect(homeSearch({ city: 1 })).toEqual({});
    expect(homeSearch({ city: "toString" })).toEqual({});
  });
  it("still refuses custom", () => {
    expect(homeSearch({ period: "custom" })).toEqual({});
  });
  it("periodSearch accepts last 30 days", () => {
    expect(periodSearch({ period: "last_30_days" })).toEqual({ period: "last_30_days" });
  });
});
