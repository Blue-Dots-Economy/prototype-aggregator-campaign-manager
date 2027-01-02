import { describe, expect, it } from "vitest";
import { coverageNote } from "./MarketKpis";
import type { MarketData } from "./datasets";
import type { MarketView } from "./view";

const cov = (kind: string, outside: number) => ({ district: "", instance: "UP", kind, total_live: 100, usable: 80, outside_district: outside, default_point: 5, no_location: 5, usable_pct: 80 });
const mv = { result: { markets: [], seekers: 0, demand: 0, rate: 0 }, view: { district: "Ghaziabad", measure: "postings", age: "all" }, role: null } as unknown as MarketView;
const text = (outside: number) =>
  coverageNote({ coverage: [cov("Seekers", outside), cov("Job postings", outside)] } as unknown as MarketData, mv) ?? "";

describe("MarketKpis location note", () => {
  it("keeps a space between its sentences", () => {
    expect(text(0)).toContain("not on the map. Many of the pins");
    expect(text(3)).toContain("not on the map. 3 postings and 3 seekers are placed outside the districts shown. Many of the pins");
  });
  it("is empty when the state has no coverage row", () => {
    expect(coverageNote({ coverage: [] } as unknown as MarketData, mv)).toBeNull();
  });
});
