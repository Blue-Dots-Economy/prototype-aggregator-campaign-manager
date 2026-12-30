import { describe, expect, it } from "vitest";
import { campaignKey, findListedCampaign, regionSearch } from "./campaign-identity";

const c = (campaignType: string, campaignDate: string | null, region: string | null) => ({ campaignType, campaignDate, region });
const list = [c("KKB_Day24", "2026-12-10", "GZB"), c("KKB_Day24", "2026-12-10", "KA"), c("KKB_Day24", "2026-12-03", null)];

describe("campaign identity", () => {
  it("keys a GZB and a KA run of the same type and day apart", () => {
    expect(campaignKey(list[0])).not.toBe(campaignKey(list[1]));
    expect(new Set(list.map(campaignKey)).size).toBe(3);
  });

  it("finds the region a link names, and the first match for old links without one", () => {
    expect(findListedCampaign(list, "KKB_Day24", "2026-12-10", "KA")).toBe(list[1]);
    expect(findListedCampaign(list, "KKB_Day24", "2026-12-10")).toBe(list[0]);
    expect(findListedCampaign(list, "KKB_Day24")).toBe(list[0]);
    expect(findListedCampaign(list, "KKB_Day24", "2026-12-03", "KA")).toBe(list[2]);
    expect(findListedCampaign(list, "KKB_Day24", "2030-01-01")).toBeUndefined();
  });

  it("prefers an undated run when the link has no date, within its region", () => {
    const undated = c("KKB_Day24", null, "KA");
    const rows = [...list, undated];
    expect(findListedCampaign(rows, "KKB_Day24")).toBe(undated);
    expect(findListedCampaign(rows, "KKB_Day24", undefined, "KA")).toBe(undated);
    expect(findListedCampaign(rows, "KKB_Day24", "2026-12-10", "KA")).toBe(list[1]);
    expect(findListedCampaign(rows, "KKB_Day24", undefined, "GZB")).toBe(list[0]);
  });

  it("puts only a single region in the link", () => {
    expect(regionSearch("KA")).toBe("KA");
    expect(regionSearch(null)).toBeUndefined();
    expect(regionSearch("Ghaziabad")).toBeUndefined();
  });
});
