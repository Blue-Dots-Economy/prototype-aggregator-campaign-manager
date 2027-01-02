import { describe, expect, it } from "vitest";
import { campaignOf, extraColumnsFor, fmtDay, parseCallsSearch, statusesFor } from "./calls-view";

describe("calls view", () => {
  it("shows intent and drop reason for KKB, job status for DKB", () => {
    expect(extraColumnsFor("kkb")).toEqual(["intent", "drop"]);
    expect(extraColumnsFor("dkb")).toEqual(["job"]);
  });
  it("offers Applied to a job only for KKB", () => {
    expect(statusesFor("kkb")).toContain("applied");
    expect(statusesFor("dkb")).not.toContain("applied");
  });
  it("keeps valid URL values and drops the rest", () => {
    expect(parseCallsSearch({ program: "dkb", city: "Hubli-Dharwad", from: "2026-12-01", to: "2026-12-30", status: "answered" }))
      .toEqual({ program: "dkb", city: "Hubli-Dharwad", from: "2026-12-01", to: "2026-12-30", status: "answered" });
    expect(parseCallsSearch({ program: "x", city: "Delhi", from: "1 Dec", status: "nope" })).toEqual({});
    expect(parseCallsSearch({ program: "dkb", status: "applied" })).toEqual({ program: "dkb" });
    expect(parseCallsSearch({ status: "applied" })).toEqual({ status: "applied" });
  });
  it("formats dates and campaigns for the table", () => {
    expect(fmtDay("2026-12-01")).toBe("1 Dec");
    expect(fmtDay(null)).toBe("–");
    expect(campaignOf({ campaign_type: "Mela", language: "Hindi", channel: "inbound" })).toBe("Mela · Hindi · inbound");
    expect(campaignOf({ campaign_type: null, language: null, channel: null })).toBe("–");
  });
});

describe("dates on the Calls page", () => {
  it("drops impossible days from a link", () => {
    expect(parseCallsSearch({ from: "2026-02-30", to: "2026-13-01" })).toEqual({});
    expect(parseCallsSearch({ from: "2026-02-28", to: "2026-03-01" })).toEqual({ from: "2026-02-28", to: "2026-03-01" });
  });
  it("shows the day of a campaign date that carries a time", () => {
    expect(fmtDay("2026-12-17 10:00")).toBe(fmtDay("2026-12-17"));
    expect(fmtDay("2026-12-17")).not.toContain("Invalid");
    expect(fmtDay("2026-12-17", true)).toContain("2026");
  });
});
