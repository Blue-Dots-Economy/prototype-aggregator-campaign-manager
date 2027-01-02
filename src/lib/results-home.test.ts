import { describe, expect, it } from "vitest";
import { applicationsOf, resultsSearch, storySummary, countsOf, dailyOf, instancesFor, istInstants, profileTotals, lastDays, movedRows, num, pctChange, pointsChange, previousRange, ratio, recentCampaigns, todayIst } from "./results-home";
import type { AggregatePayload } from "./snapshot.functions";

const payload = (metrics: Record<string, number>, perDay: Array<Record<string, unknown>> = []) =>
  ({ metrics, aggregates: { perDay } }) as unknown as AggregatePayload;

describe("results-home ranges", () => {
  it("IST today rolls over at 18:30 UTC", () => {
    expect(todayIst(Date.parse("2026-12-16T18:29:00Z"))).toBe("2026-12-16");
    expect(todayIst(Date.parse("2026-12-16T18:31:00Z"))).toBe("2026-12-17");
  });
  it("last 30 days and the 30 before", () => {
    const r = lastDays(30, "2026-12-16");
    expect(r).toEqual({ from: "2026-11-17", to: "2026-12-16" });
    expect(previousRange(r)).toEqual({ from: "2026-10-18", to: "2026-11-16" });
  });
});

describe("results-home numbers", () => {
  it("num ignores missing and non-numbers", () => {
    expect(num({ a: 3, b: "x" }, "a")).toBe(3);
    expect(num({ b: "x" }, "b")).toBe(0);
    expect(num(undefined, "a")).toBe(0);
  });
  it("rates and changes", () => {
    expect(ratio(1, 0)).toBeNull();
    expect(pointsChange(0.5, 0.4)).toBeCloseTo(10);
    expect(pointsChange(0.5, null)).toBeNull();
    expect(pctChange(150, 100)).toBe(50);
    expect(pctChange(5, 0)).toBeNull();
  });
  it("daily sums both programs by date", () => {
    const d = dailyOf([
      payload({}, [{ date: "2026-12-02", rows: 10, answered: 4, engaged: 2, converted: 1, high_intent: 1 }]),
      payload({}, [{ date: "2026-12-02", rows: 5, answered: 1, engaged: 0, converted: 0, high_intent: 0 }, { date: "2026-12-01", rows: 1, answered: 1, engaged: 1, converted: 1, high_intent: 0 }]),
      undefined,
    ]);
    expect(d.map((x) => x.date)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(d[1]).toEqual({ date: "2026-12-02", rows: 15, answered: 5, engaged: 2, applied: 1, highIntent: 1 });
  });
  it("counts merge labels and drop zeros", () => {
    const rows = countsOf([[{ reason: "busy", count: 2 }, { reason: "", count: 1 }], [{ reason: "busy", count: 3 }, { reason: "x", count: 0 }]], (r) => r.reason, (r) => r.count);
    expect(rows).toEqual([{ label: "busy", count: 5 }, { label: "Not recorded", count: 1 }]);
  });
  it("recent campaigns newest first across programs", () => {
    const c = (campaignDate: string, totalCalls = 1) => ({ campaignType: "t", campaignDate, language: null, region: null, totalCalls, answered: 0, engaged: 0, highIntent: 0, converted: 0 });
    const r = recentCampaigns({ kkb: [c("2026-12-01")], dkb: [c("2026-12-03")] });
    expect(r.map((x) => x.program)).toEqual(["dkb", "kkb"]);
  });
  it("moved rows compare each program with its previous period", () => {
    const rows = movedRows(
      { kkb: payload({ totalCalls: 100, answeredCalls: 50, applicationsSubmitted: 5, applicationsTotal: 6, totalApplications: 8 }), dkb: payload({ totalCalls: 10, answeredCalls: 5, newJobsPosted: 2 }) },
      { kkb: payload({ totalCalls: 40, answeredCalls: 10, applicationsSubmitted: 1, totalApplications: 2 }) },
    );
    expect(rows[0]).toMatchObject({ label: "KKB", calls: 100, prevCalls: 40, connect: 0.5, prevConnect: 0.25, applied: 8, prevApplied: 2 }); // jobs applied to, as the "Applications submitted" tile
    expect(rows[1]).toMatchObject({ label: "DKB", prevCalls: 0, prevConnect: null, applied: 2 });
  });
});

describe("applicationsOf", () => {
  it("is the jobs applied to, never calls with an application", () => {
    expect(applicationsOf({ totalApplications: 8, applicationsSubmitted: 5, applicationsTotal: 6 })).toBe(8);
    expect(applicationsOf({ totalApplications: 0, applicationsSubmitted: 0, applicationsTotal: 3 })).toBe(0); // only blocked attempts
  });
  it("is null when the source did not report it", () => {
    expect(applicationsOf(undefined)).toBeNull();
    expect(applicationsOf({ applicationsTotal: 6 })).toBeNull();
    expect(applicationsOf({ totalApplications: 0, applicationsSubmitted: 5 })).toBeNull();
  });
});

describe("results-home Blue Dots helpers", () => {
  it("IST whole days as instants", () => {
    expect(istInstants({ from: "2026-12-01", to: "2026-12-01" })).toEqual({ from: "2026-11-30T18:30:00.000Z", to: "2026-12-01T18:30:00.000Z" });
  });
  it("instances per state", () => {
    expect(instancesFor("GZB")).toEqual(["UP"]);
    expect(instancesFor("KA")).toEqual(["KA"]);
    expect(instancesFor("all")).toEqual(["UP", "KA"]);
  });
  it("sums seekers across arms and reads", () => {
    const arm = (n: number) => ({ seekers: { signedUp: n, started: n - 1, live: n - 2, applied: 1, fields: { total: n - 2, location: 1 } } });
    expect(profileTotals([{ arms: { a: arm(5), b: arm(3) } }, undefined, { arms: { c: arm(4) } }]))
      .toEqual({ joined: 12, profiles: 9, live: 6, appliedInApp: 3, withLocation: 3, liveCounted: 6 });
  });
});

describe("storySummary", () => {
  const base = { calls: 1100, answered: 450, people: 900, engagedCalls: 200, kkbAnswered: 400, highIntent: 60, appliedPeople: 30, applications: 45, applicationsKnown: true, joined: 80, joinedByCall: 50, jobsPosted: 7, openings: 15 };
  it("tells the period as one plain story", () => {
    const s = storySummary(base);
    expect(s).toEqual([
      "The bots made 1,100 calls and 450 (40.9%) were answered; job seeker bots reached 900 different people.",
      "200 job seeker calls became a real conversation, and 60 people clearly want a job now.",
      "30 people applied to 45 jobs on a call.",
      "80 people joined Blue Dots, 50 of them through a bot call.",
      "7 employers posted new jobs, with 15 openings.",
    ]);
  });
  it("names the wider area of the joined count", () => {
    expect(storySummary({ ...base, joinedArea: "all of Uttar Pradesh" })[3]).toBe("80 people joined Blue Dots in all of Uttar Pradesh, 50 of them through a bot call.");
  });
  it("leaves out what is not known or is zero", () => {
    const s = storySummary({ ...base, applicationsKnown: false, joined: null, jobsPosted: 0, openings: 0 });
    expect(s[2]).toBe("30 people applied to a job on a call.");
    expect(s.join(" ")).not.toContain("joined Blue Dots");
    expect(s.join(" ")).not.toContain("employers posted");
  });
});

describe("one of each", () => {
  it("says call, person, job and employer for 1", () => {
    const s = storySummary({ calls: 1, answered: 1, people: 1, engagedCalls: 1, kkbAnswered: 1, highIntent: 1, appliedPeople: 1, applications: 1, applicationsKnown: true, joined: 1, joinedByCall: 1, jobsPosted: 1, openings: 1 });
    expect(s).toEqual([
      "The bots made 1 call and 1 (100.0%) was answered; job seeker bots reached 1 person.",
      "1 job seeker call became a real conversation, and 1 person clearly wants a job now.",
      "1 person applied to 1 job on a call.",
      "1 person joined Blue Dots, 1 of them through a bot call.",
      "1 employer posted new jobs, with 1 opening.",
    ]);
  });
});

describe("resultsSearch (page link)", () => {
  it("keeps known values and drops bad ones", () => {
    expect(resultsSearch({ city: "KA", calls: "inbound", from: "2026-12-01", to: "2026-12-07" }, "2026-12-31")).toEqual({ city: "KA", calls: "inbound", from: "2026-12-01", to: "2026-12-07" });
    expect(resultsSearch({ city: "Lucknow", calls: "x" }, "2026-12-31")).toEqual({});
    expect(resultsSearch({ from: "2026-02-31", to: "2026-03-05" }, "2026-12-31")).toEqual({});
    expect(resultsSearch({ from: "2026-13-01", to: "2026-12-05" }, "2026-12-31")).toEqual({});
    expect(resultsSearch({ from: "2026-12-07", to: "2026-12-01" }, "2026-12-31")).toEqual({});
    expect(resultsSearch({ from: "2026-12-01", to: "2027-01-05" }, "2026-12-31")).toEqual({});
    expect(resultsSearch({ from: "2026-12-01" }, "2026-12-31")).toEqual({});
  });
});
