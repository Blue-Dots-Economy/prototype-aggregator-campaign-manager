import { describe, expect, it } from "vitest";
import { buildMarketData, districtOf, employerOf, familyOf, seekerFamily, marketOf, openingsOf, toItem, JOB, SEEKER, type RawAction, type RawItem } from "./market-map.model";

const NOW = Date.parse("2026-12-27T00:00:00Z");
const day = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const raw = (id: string, over: Partial<RawItem> = {}): RawItem => ({ item_id: id, instance: "UP", item_type: SEEKER, lat: 28.668, lng: 77.44, is_default_geo: false, created_at: day(5), ...over });
const apply = (s: string, j: string, status = "created"): RawAction => ({ action_id: s + j + status, instance: "UP", source_item_id: s, target_item_id: j, source_item_type: SEEKER, target_item_type: JOB, action_status: status, created_at: day(1) });

describe("market map model", () => {
  it("places a pin in its district and nearest market, REST beyond the radius", () => {
    expect(districtOf("UP", 28.668, 77.44)).toBe("Ghaziabad");
    expect(districtOf("KA", 28.668, 77.44)).toBeNull();
    expect(marketOf("Ghaziabad", 28.668, 77.44)).toBe("GZB-01");
    expect(marketOf("Ghaziabad", 29.5, 77.44)).toBe("GZB-REST");
  });
  it("treats a 0,0 pin as no location", () => {
    expect(toItem(raw("z", { lat: 0, lng: 0 })).bad).toBe("no_location");
    expect(toItem(raw("p")).bad).toBeNull();
  });
  it("reads openings from free text", () => {
    expect(["5-10, call 9876543210", "10000000000", "abc", null, "0"].map(openingsOf)).toEqual([5, 1, 1, 1, 0]);
    expect(["call 9876543210", "need 80", "Call 98765 43210"].map(openingsOf)).toEqual([1, 50, 1]);
    expect(["+91 9876543210", "+91-9876543210", "3 posts, +91 98765-43210"].map(openingsOf)).toEqual([1, 1, 3]);
    expect(["5-10 9876543210", "10 98765 43210", "10 20 30"].map(openingsOf)).toEqual([5, 10, 10]);
  });
  it("sorts text into the first matching kind of work, on whole words where the rule says so", () => {
    expect(["", "it support", "with", "ac mechanic", "हाईस्कूल", "astronaut"].map(familyOf)).toEqual(["Not stated", "IT & software", "Other", "Mechanic, auto & AC", "Studied, no trade stated", "Other"]);
  });
  it("takes a seeker's kind of work from the trade, education only as a fallback", () => {
    expect(seekerFamily({ itiTrade: "Driver", collegeQualification: "B.Com" })).toBe("Logistics & delivery");
    expect(seekerFamily({ collegeQualification: "B.Com" })).toBe("Accounts & finance");
    expect(seekerFamily({ itiTrade: "astronaut", schoolQualification: "12th" })).toBe("Studied, no trade stated");
  });
  it("leaves test postings out of every count", () => {
    const d = buildMarketData([raw("t1", { item_type: JOB, role: "Fitter", jobProviderName: "Test Company" }), raw("j1", { item_type: JOB, role: "Fitter", jobProviderName: "Vrl" })].map(toItem), [], [], NOW);
    expect(d.markets.find((m) => m.market_id === "GZB-01")).toMatchObject({ postings: 1 });
  });
  it("merges employer spellings and drops test and nameless postings", () => {
    expect(employerOf("V R L Limited")?.key).toBe(employerOf("Vrl")?.key);
    expect([employerOf("Test Company"), employerOf(" "), employerOf("Testing Labs")?.name]).toEqual([null, null, "Testing Labs"]);
  });
  it("keeps phone numbers out of employer names and keeps acronyms", () => {
    expect(employerOf("Ramesh Kirana 98765 43210")?.name).toBe("Ramesh Kirana");
    expect(employerOf("+91 9876543210")).toBeNull();
    expect(employerOf("SBI life INSURANCE")?.name).toBe("SBI Life Insurance");
    expect(employerOf("SHRI BALAJI ENTERPRISES")?.name).toBe("Shri Balaji Enterprises");
    expect(employerOf("abcd 9876543210")).toBeNull();
  });
  it("leaves a test posting with a phone number in its name out of the counts", () => {
    const d = buildMarketData([raw("t1", { item_type: JOB, role: "Fitter", jobProviderName: "abcd 9876543210" })].map(toItem), [], [], NOW);
    expect(d.markets.find((m) => m.market_id === "GZB-01")?.postings ?? 0).toBe(0);
  });
  it("leaves applications to a test posting that is no longer live out of the flows", () => {
    const d = buildMarketData([raw("s1")].map(toItem), [raw("t0", { item_type: JOB, role: "Fitter", jobProviderName: "Test Company" })].map(toItem), [apply("s1", "t0")], NOW);
    expect(d.flows).toEqual([]);
  });
  it("leaves applications to test postings out of the flows", () => {
    const d = buildMarketData([raw("s1"), raw("t1", { item_type: JOB, role: "Fitter", jobProviderName: "Test Company" })].map(toItem), [], [apply("s1", "t1")], NOW);
    expect(d.flows).toEqual([]);
  });
  it("counts live items on the map, keeps the unplaced in coverage, and traces applications", () => {
    const live = [
      raw("s1", { itiTrade: "Fitter" }), raw("s2", { is_default_geo: true }), raw("s3", { lat: null, lng: null }),
      raw("j1", { item_type: JOB, role: "Fitter", positions: "3", jobProviderName: "Vrl" }),
      raw("j2", { item_type: JOB, role: "Fitter", created_at: day(40), jobProviderName: "Vrl" }),
    ].map(toItem);
    const d = buildMarketData(live, [raw("old")].map(toItem), [apply("s1", "j1", "accepted"), apply("old", "j1"), apply("gone", "j1"), apply("s1", "j2", "cancelled")], NOW);
    expect(d.markets.find((m) => m.market_id === "GZB-01")).toMatchObject({ seekers: 1, postings: 2, openings: 4, postings_30d: 1, openings_30d: 3 });
    expect(d.markets.length).toBeGreaterThanOrEqual(69);
    expect(d.coverage.find((c) => c.district === "" && c.kind === "Seekers")).toMatchObject({ total_live: 3, usable: 1, default_point: 1, no_location: 1, usable_pct: 33.3 });
    expect(d.pool).toEqual([expect.objectContaining({ family: "Fitter & maintenance", jobs: 2, hard_jobs: 2, seekers: 1, stranded_seekers: 0 })]);
    expect(d.flows).toEqual([
      { district: "Ghaziabad", from_market: "GZB-01", to_market: "GZB-01", applications: 2, accepted: 1, applications_recent: 2 },
      { district: "Ghaziabad", from_market: "unknown", to_market: "GZB-01", applications: 1, accepted: 0, applications_recent: 1 },
    ]);
    expect(d.employers).toEqual([expect.objectContaining({ employer: "Vrl", postings: 2, openings: 4, applications: 3, accepted: 1, employers_in_market: 1 })]);
    expect(JSON.stringify(d)).not.toContain("s1"); // counts only, no ids
  });
});
