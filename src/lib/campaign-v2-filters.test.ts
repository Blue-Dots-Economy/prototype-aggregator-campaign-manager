import { describe, it, expect } from "vitest";
import { pilotFilters } from "./campaign-v2-filters";

const base = { state: "GZB", dateFrom: null, dateTo: null, campaignType: "all", channel: "inbound" } as const;

describe("pilotFilters", () => {
  it("scopes KKB inbound for Ghaziabad by the inbound campaign name", () => {
    const { filters } = pilotFilters("kkb", { ...base });
    expect(filters.state).toBe("all");
    expect(filters.campaign).toBe("inbound_gzb_hindi");
  });
  it("leaves DKB untouched (its inbound rows carry a city)", () => {
    expect(pilotFilters("dkb", { ...base }).filters).toEqual(base);
  });
});
