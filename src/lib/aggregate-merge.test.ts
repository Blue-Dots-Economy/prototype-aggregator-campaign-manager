import { describe, expect, it } from "vitest";
import { mergePayloads, mergeAggregates, mergeCallIds, mergeDropAnalysis, mergeDurations, mergeMetrics, pickDropCauses, withKa } from "./aggregate-merge";
import type { ProgramAggregates } from "./snapshot.functions";

const agg = (over: Partial<ProgramAggregates>): ProgramAggregates => ({
  kpis: {}, perDay: [], drops: [], intents: [], regions: [], phases: [], jobStatus: [], outcomes: [], dkbIntents: [], dropAnalysis: [], ...over,
});

describe("mergeMetrics", () => {
  it("adds counts and weights avgDuration by answered calls", () => {
    expect(mergeMetrics({ program: "kkb", totalCalls: 10, answeredCalls: 1, avgDuration: 40 }, { program: "kkb", totalCalls: 5, answeredCalls: 3, avgDuration: 20 }))
      .toEqual({ program: "kkb", totalCalls: 15, answeredCalls: 4, avgDuration: 25 });
  });
  it("gives avgDuration 0 when nobody answered", () => {
    expect(mergeMetrics({ answeredCalls: 0, avgDuration: 0 }, { answeredCalls: 0, avgDuration: 0 }).avgDuration).toBe(0);
  });
});

describe("mergeAggregates", () => {
  it("sums matching labels, keeps distinct ones and recomputes answered_pct", () => {
    const day = (rows: number, answered: number, language = "hi", date = "2026-12-01") => ({ day: "1", date, type: "t", language, rows, answered, engaged: 1, converted: 0, new_jobs: 0, answered_pct: 0, high_intent: 1 });
    const out = mergeAggregates(
      agg({ kpis: { total_rows: 4 }, perDay: [day(4, 1)], drops: [{ reason: "x", count: 2 }], regions: [{ region: "GZB", count: 4 }], dropAnalysis: [{ stage: "s", reason: "r", gzb: 2, ka: 0, total: 2 }] }),
      agg({ kpis: { total_rows: 6 }, perDay: [day(6, 4, "kn"), day(1, 1, "kn", "2026-12-02")], drops: [{ reason: "x", count: 1 }, { reason: "y", count: 5 }], regions: [{ region: "KA", count: 6 }], dropAnalysis: [{ stage: "s", reason: "r", gzb: 0, ka: 3, total: 3 }] }),
    );
    expect(out.kpis.total_rows).toBe(10);
    // Same date from Hindi and Kannada projects is one row.
    expect(out.perDay).toEqual([{ ...day(10, 5), engaged: 2, high_intent: 2, answered_pct: 50 }, { ...day(1, 1, "kn", "2026-12-02"), answered_pct: 100 }]);
    expect(out.drops).toEqual([{ reason: "x", count: 3 }, { reason: "y", count: 5 }]);
    expect(out.regions).toEqual([{ region: "GZB", count: 4 }, { region: "KA", count: 6 }]);
    expect(out.dropAnalysis).toEqual([{ stage: "s", reason: "r", gzb: 2, ka: 3, total: 5 }]);
  });
  it("recomputes kpi percentages from merged counts", () => {
    const out = mergeAggregates(
      agg({ kpis: { total_calls: 10, answered: 5, answered_pct: 50, engaged: 1, engaged_pct: 10 } }),
      agg({ kpis: { total_calls: 30, answered: 3, answered_pct: 10, engaged: 3, engaged_pct: 10 } }),
    );
    expect(out.kpis).toMatchObject({ total_calls: 40, answered_pct: 20, engaged_pct: 10 });
  });
});

describe("mergeDropAnalysis", () => {
  it("adds matching buckets and reasons and recomputes totals", () => {
    const out = mergeDropAnalysis(
      { stages: [{ key: "a", label: "A" }], buckets: [{ bucket: "x", byStage: { a: 2 }, total: 2, raw: [{ reason: "r", count: 2 }] }], maxCell: 2, grandTotal: 2 },
      { stages: [{ key: "a", label: "A" }, { key: "b", label: "B" }], buckets: [{ bucket: "x", byStage: { a: 3, b: 1 }, total: 4, raw: [{ reason: "r", count: 3 }, { reason: "s", count: 1 }] }, { bucket: "y", byStage: { b: 9 }, total: 9, raw: [] }], maxCell: 9, grandTotal: 13 },
    );
    expect(out.stages.map((st) => st.key)).toEqual(["a", "b"]);
    expect(out.buckets[0]).toEqual({ bucket: "x", byStage: { a: 5, b: 1 }, total: 6, raw: [{ reason: "r", count: 5 }, { reason: "s", count: 1 }] });
    expect(out.maxCell).toBe(9);
    expect(out.grandTotal).toBe(15);
  });
});

describe("mergeDurations", () => {
  it("weights each stage by that stage's calls and ignores a side with none", () => {
    expect(mergeDurations({ picked: 60, engaged: 90, jobs: 0 }, { picked: 30, engaged: 0, jobs: 40 }, { answeredCalls: 1, engagedCalls: 5 }, { answeredCalls: 2 }))
      .toEqual({ picked: 40, engaged: 90, jobs: 40 });
  });
  it("falls back to an even average without weights", () => {
    expect(mergeDurations({ picked: 60 }, { picked: 30 }, {}, {})).toEqual({ picked: 45 });
  });
});

describe("mergeCallIds and pickDropCauses", () => {
  it("joins ids and adds counts", () => {
    expect(mergeCallIds({ count: 3, ids: ["a"] }, { count: 2, ids: ["b"] })).toEqual({ count: 5, ids: ["a", "b"] });
  });
  it("uses the project holding the campaign's calls", () => {
    const p = (sampleCalls: number) => ({ sampleCalls, region: null, highIntentNonApply: { segment: 0, top: [] }, phaseShare: [] });
    expect(pickDropCauses(p(0), p(40)).sampleCalls).toBe(40);
    expect(pickDropCauses(p(10), p(0)).sampleCalls).toBe(10);
  });
});

describe("mergePayloads", () => {
  it("flags Hubli as missing only when its read fails, not when it is empty", () => {
    const base = { source: "snapshot" as const, hasSnapshot: true, totalRows: 5, snapshotRowCount: 5, connectionCount: 1, lastSyncedAt: null, syncStatus: "ok",
      aggregates: { kpis: {}, perDay: [], drops: [], intents: [], regions: [], phases: [], jobStatus: [], outcomes: [], dkbIntents: [], dropAnalysis: [] }, metricGroups: [], metrics: {}, campaigns: [] };
    const out = mergePayloads(base, { ...base, source: "empty", hasSnapshot: false, totalRows: 0, emptyReason: "no_snapshot" });
    expect(out.totalRows).toBe(5);
    expect(out.missingSource).toBeUndefined();
    expect(mergePayloads(base, { ...base, error: "boom" }).missingSource).toBe("Hubli-Dharwad");
  });

  it("keeps the main sync time when the KA project has no sync row", () => {
    const base = { source: "snapshot" as const, hasSnapshot: true, totalRows: 5, snapshotRowCount: 5, connectionCount: 1, lastSyncedAt: "2026-12-18T01:00:00Z", syncStatus: "ok",
      aggregates: { kpis: {}, perDay: [], drops: [], intents: [], regions: [], phases: [], jobStatus: [], outcomes: [], dkbIntents: [], dropAnalysis: [] }, metricGroups: [], metrics: {}, campaigns: [] };
    expect(mergePayloads(base, { ...base, lastSyncedAt: null }).lastSyncedAt).toBe("2026-12-18T01:00:00Z");
    expect(mergePayloads(base, { ...base, lastSyncedAt: "2026-12-17T01:00:00Z" }).lastSyncedAt).toBe("2026-12-17T01:00:00Z");
  });
});

describe("withKa", () => {
  const add = (a: { n: number }, b: { n: number }) => ({ n: a.n + b.n });
  it("merges when the Hubli leg answered", () => {
    expect(withKa({ n: 1 }, { n: 2 }, add)).toEqual({ n: 3 });
  });
  it("keeps main and flags kaUnavailable when the Hubli leg failed", () => {
    expect(withKa({ n: 1 }, null, add)).toEqual({ n: 1, kaUnavailable: true });
  });
});
