import { describe, expect, it } from "vitest";
import { bestWorstDays, bestWorstHour, byAttempt, endStages, needsAttention, peopleFunnel, stageOfRaya } from "./campaign-deep";

const person = (reached: boolean, k: number, people: number, overrides = {}) => ({
  reached, k, people, engaged_reported: 0, engaged: 0, applied_reported: 0, applied: 0, ...overrides,
});

describe("campaign deep helpers", () => {
  it("keeps contacts at or above dialled and marks the biggest people loss", () => {
    const steps = peopleFunnel({ contacts: 1, people: [
      person(false, 1, 6), person(true, 1, 4, { engaged_reported: 4, engaged: 1, applied_reported: 4, applied: 1 }),
    ] });
    expect(steps.map((step) => step.value)).toEqual([10, 10, 4, 1, 1]);
    expect(steps[2]).toMatchObject({ lost: 6, lostShare: 0.6, biggestLoss: true });
  });

  it("leaves engaged null when unreported and measures applied against its own base", () => {
    const steps = peopleFunnel({ contacts: 5, people: [person(true, 1, 5, { applied_reported: 2, applied: 1 })] });
    expect(steps[3]).toMatchObject({ value: null, reported: 0, lost: null });
    expect(steps[4]).toMatchObject({ value: 1, reported: 2, before: 2, lost: 1 });
  });

  it("combines retries into 4+ and separates first-connection attempts", () => {
    expect(byAttempt([person(false, 4, 2), person(false, 8, 1), person(true, 2, 3), person(true, 4, 4)])).toEqual([
      { attempt: 1, label: "1", reached: 0, neverReached: 0 },
      { attempt: 2, label: "2", reached: 3, neverReached: 0 },
      { attempt: 3, label: "3", reached: 0, neverReached: 0 },
      { attempt: 4, label: "4+", reached: 4, neverReached: 3 },
    ]);
  });

  it("requires two qualifying hours and days for best/worst", () => {
    expect(bestWorstHour([{ hour: 9, calls: 29, connected: 29, avg_talk_s: 20 }])).toBeNull();
    expect(bestWorstHour([
      { hour: 9, calls: 30, connected: 15, avg_talk_s: 20 },
      { hour: 10, calls: 40, connected: 30, avg_talk_s: 20 },
    ])).toMatchObject({ best: { hour: 10, rate: 0.75 }, worst: { hour: 9, rate: 0.5 } });
    expect(bestWorstDays([
      { day: "2026-12-01", calls: 50, connected: 25 },
      { day: "2026-12-02", calls: 60, connected: 40 },
    ])).toMatchObject({ best: { day: "2026-12-02" }, worst: { day: "2026-12-01" } });
  });

  it("counts empty and unknown stages as missing", () => {
    const result = endStages([{ stage: "talk", calls: 4 }, { stage: "unknown", calls: 2 }, { stage: "", calls: 1 }]);
    expect(result).toMatchObject({ total: 7, staged: 4, missing: 3 });
    expect(result.rows.find((row) => row.stage === "talk")).toMatchObject({ calls: 4, share: 1 });
  });

  it("maps every Raya stage rule", () => {
    expect(stageOfRaya("Call failed")).toBe("failed");
    expect(stageOfRaya("error")).toBe("failed");
    expect(stageOfRaya("Stopped")).toBe("stopped");
    expect(stageOfRaya("paused")).toBe("stopped");
    expect(stageOfRaya("Not Started")).toBe("created");
    expect(stageOfRaya("not_started")).toBe("created");
    expect(stageOfRaya("inactive")).toBe("finished");
    expect(stageOfRaya("complete")).toBe("finished");
    expect(stageOfRaya("completed")).toBe("finished");
    expect(stageOfRaya("done")).toBe("finished");
    expect(stageOfRaya("finished")).toBe("finished");
    expect(stageOfRaya("running")).toBe("running");
    expect(stageOfRaya(null)).toBe("unknown");
  });

  it("flags recent stopped and all failed batches, but not an eight-day-old stop", () => {
    const now = Date.parse("2026-12-14T00:00:00Z");
    expect(needsAttention({ status: "stopped", created_at: "2026-12-06T00:00:00Z" }, now)).toBe(false);
    expect(needsAttention({ status: "stopped", last_call: "2026-12-10T00:00:00Z", created_at: "2026-12-01T00:00:00Z" }, now)).toBe(true);
    expect(needsAttention({ status: "failed", created_at: "2025-01-01T00:00:00Z" }, now)).toBe(true);
  });
});

it("never counts unreported engagement or applications as people lost", () => {
  const steps = peopleFunnel({ contacts: 100, people: [person(true, 1, 100, { engaged_reported: 20, engaged: 15, applied_reported: 10, applied: 4 })] });
  expect(steps[3]).toMatchObject({ before: 20, value: 15, lost: 5, lostShare: 0.25 });
  expect(steps[4]).toMatchObject({ before: 10, value: 4, lost: 6, lostShare: 0.6 });
});
