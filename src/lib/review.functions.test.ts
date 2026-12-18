import { describe, expect, it } from "vitest";
import { isMissingRelation, masterSources } from "./review.functions";

describe("masterSources", () => {
  const urls = { routedUrl: "https://new.example", gzbUrl: "https://gzb.example", kaUrl: "https://ka.example" };
  it("checks KA first for Hubli-Dharwad KKB", () => {
    expect(masterSources({ dataset: "kkb", cityCampaign: "Hubli-Dharwad", ...urls })).toEqual(["ka", "routed", "gzb"]);
  });
  it("checks the routed project first for Ghaziabad KKB and never KA for DKB", () => {
    expect(masterSources({ dataset: "kkb", cityCampaign: "Ghaziabad", ...urls })).toEqual(["routed", "gzb", "ka"]);
    expect(masterSources({ dataset: "dkb", cityCampaign: "Ghaziabad", ...urls })).toEqual(["routed", "gzb"]);
  });
  it("drops sources that point at the same project or are not configured", () => {
    expect(masterSources({ dataset: "dkb", routedUrl: "https://gzb.example/", gzbUrl: "https://gzb.example" })).toEqual(["routed"]);
    expect(masterSources({ dataset: "kkb", cityCampaign: "Hubli-Dharwad", routedUrl: "https://ka.example", kaUrl: "https://ka.example" })).toEqual(["ka"]);
    expect(masterSources({ dataset: "dkb" })).toEqual(["routed"]);
  });
});

describe("isMissingRelation", () => {
  it("treats missing tables and columns as not found", () => {
    expect(isMissingRelation({ code: "42P01", message: 'relation "dkb_mastersheet" does not exist' })).toBe(true);
    expect(isMissingRelation({ code: "42703", message: "column dkb_mastersheet.raya_call_id does not exist" })).toBe(true);
    expect(isMissingRelation({ code: "PGRST205", message: "Could not find the table" })).toBe(true);
  });
  it("keeps real failures", () => {
    expect(isMissingRelation({ code: "57014", message: "canceling statement due to statement timeout" })).toBe(false);
    expect(isMissingRelation(null)).toBe(false);
  });
});
