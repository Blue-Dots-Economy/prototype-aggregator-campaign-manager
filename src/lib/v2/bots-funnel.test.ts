import { describe, expect, it } from "vitest";
import { answeredCalls, dkbSteps, firstAnswerShares, kkbSteps, nestedFunnel, rateLabel } from "./bots-funnel";

describe("nestedFunnel", () => {
  it("rates each step against the step before, with n", () => {
    const rows = nestedFunnel([{ label: "Answered", n: 200 }, { label: "Engaged", n: 50 }, { label: "Applied", n: 10 }]);
    expect(rows.map((r) => [r.base, r.rate])).toEqual([[null, null], [200, 0.25], [50, 0.2]]);
    expect(rows[2]?.thin).toBe(false);
  });
  it("marks a base under 30 as thin and a step bigger than its parent as not nested", () => {
    const rows = nestedFunnel([{ label: "Answered", n: 20 }, { label: "Engaged", n: 25 }]);
    expect(rows[1]?.thin).toBe(true);
    expect(rows[1]?.notNested).toBe(true);
  });
  it("skips a missing step when rating the next one", () => {
    const rows = nestedFunnel([{ label: "A", n: 100 }, { label: "B", n: null }, { label: "C", n: 40 }]);
    expect(rows[1]?.missing).toBe(true);
    expect(rows[2]?.base).toBe(100);
  });
});

describe("program steps", () => {
  const counts = { Engaged: 40, "Jobs shown": 30, Applied: 5, "Job checked": 9, "Job still open": 6, "New job posted": 2, "Agreed to post": 1 };
  it("KKB: answered, engaged, jobs shown, applied, services accepted (not tracked)", () => {
    expect(kkbSteps(counts, 100)).toEqual([
      { label: "Answered", n: 100 }, { label: "Engaged", n: 40 }, { label: "Jobs shown", n: 30 },
      { label: "Applied", n: 5 }, { label: "Services accepted", n: null },
    ]);
  });
  it("DKB: answered, job checked, still open, new job posted, agreed to post", () => {
    expect(dkbSteps(counts, 50).map((s) => s.n)).toEqual([50, 9, 6, 2, 1]);
  });
  it("answered leaves voicemail out", () => {
    expect(answeredCalls(120, 20)).toBe(100);
    expect(answeredCalls(5, 9)).toBe(0);
  });
});

describe("rateLabel", () => {
  it("shows n, and thin under 30", () => {
    expect(rateLabel(25, 100)).toBe("25.0% (n=100)");
    expect(rateLabel(3, 12)).toBe("25.0%, thin (n=12)");
    expect(rateLabel(0, 0)).toBe("no base (n=0)");
  });
});

describe("firstAnswerShares", () => {
  it("shares of reached people by the attempt that first reached them", () => {
    expect(firstAnswerShares([{ k: 1, people: 60 }, { k: 2, people: 30 }, { k: 3, people: 10 }])).toEqual({
      n: 100, rows: [{ k: 1, people: 60, share: 0.6 }, { k: 2, people: 30, share: 0.3 }, { k: 3, people: 10, share: 0.1 }],
    });
  });
});
