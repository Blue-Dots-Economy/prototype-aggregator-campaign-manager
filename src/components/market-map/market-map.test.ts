import { describe, expect, it } from "vitest";
import { computeDistrict, takeaway, type MarketRow } from "./lib/logic";
import { validateMarketSearch } from "./search";

describe("market map URL", () => {
  it("falls back to Ghaziabad, postings, all live", () => {
    expect(validateMarketSearch({ district: "Nowhere", age: "recent", market: 5 })).toEqual({
      district: "Ghaziabad",
      measure: "postings",
      age: "all",
      market: "",
      role: "",
    });
  });
});

describe("market map logic (unchanged from micro-market-map)", () => {
  const m = (id: string, seekers: number, postings: number): MarketRow => ({
    district: "Ghaziabad",
    market_id: id,
    market: id,
    localities: "",
    lat: 28.6,
    lng: 77.4,
    radius_km: 6,
    seekers,
    postings,
    postings_recent: postings,
    openings: postings,
    openings_recent: postings,
    postings_30d: 0,
    openings_30d: 0,
  });

  it("calls on the same rounded × district the screen shows", () => {
    const v = { district: "Ghaziabad", measure: "postings", age: "all" } as const;
    const r = computeDistrict([m("GZB-01", 100, 54), m("GZB-02", 100, 146)], null, v);
    expect(r.markets.find((x) => x.market_id === "GZB-01")).toMatchObject({ index: 0.5, call: "Supply pocket" });
  });
  it("calls no market a pocket when the district has no jobs at all", () => {
    const v = { district: "Ghaziabad", measure: "postings", age: "all" } as const;
    const r = computeDistrict([m("GZB-01", 100, 0), m("GZB-02", 100, 0)], null, v);
    expect(r.markets.map((x) => x.call)).toEqual(["Near district rate", "Near district rate"]);
    expect(r.pocket).toBeNull();
  });
  it("calls hotspots, pockets and thin markets against the district rate", () => {
    const r = computeDistrict(
      [m("GZB-01", 100, 40), m("GZB-02", 200, 10), m("GZB-03", 10, 30), m("GZB-REST", 50, 5)],
      null,
      { district: "Ghaziabad", measure: "postings", age: "all" },
    );
    expect(r.rate).toBeCloseTo(23.61, 2); // 100 x 85 postings / 360 seekers
    expect(r.markets.map((x) => [x.market_id, x.call])).toEqual([
      ["GZB-03", "Thin data"],
      ["GZB-01", "Near district rate"],
      ["GZB-02", "Supply pocket"],
      ["GZB-REST", "Not a market"],
    ]);
    expect(takeaway(r, { district: "Ghaziabad", measure: "postings", age: "all" })[1]).toBe(
      "The biggest supply pocket is GZB-02, with 200 seekers and only 10 job postings.",
    );
  });
  it("a district rate under 0.05 per 100 still finds where the jobs are", () => {
    const r = computeDistrict(
      [m("GZB-01", 4000, 3), m("GZB-02", 4000, 0), m("GZB-03", 1000, 0)],
      null,
      { district: "Ghaziabad", measure: "postings", age: "all" },
    );
    expect(r.markets.find((x) => x.market_id === "GZB-01")?.call).not.toBe("Supply pocket");
    expect(r.markets.find((x) => x.market_id === "GZB-02")?.call).toBe("Supply pocket");
  });
});
