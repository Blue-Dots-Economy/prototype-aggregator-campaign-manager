import { describe, expect, it } from "vitest";
import { rankNeeds } from "./home-needs";
import { istBounds } from "./home-registry";

const NOW = Date.parse("2026-12-15T06:00:00Z");
const h = (n: number) => new Date(NOW - n * 3_600_000).toISOString();

describe("rankNeeds", () => {
  it("returns nothing when all is well", () => {
    expect(rankNeeds({ now: NOW, sync: { lastSuccess: h(0.2), agents: [{ agent_id: "a", name: "KKB", active: true, raya_total: 10 }], sheets: [{ program: "kkb", last_synced_at: h(2), status: "ok" }] }, batches: [], issues: [] })).toEqual([]);
  });
  it("ranks stale Raya and empty Raya bots first, then stalled batches, then issues", () => {
    const needs = rankNeeds({
      now: NOW,
      sync: {
        lastSuccess: h(5),
        agents: [{ agent_id: "a", name: "KKB Hindi", active: true, raya_total: 0 }, { agent_id: "b", name: "Old", active: false, raya_total: 0 }],
        sheets: [{ program: "kkb", last_synced_at: h(40), status: "ok" }],
      },
      batches: [
        { batchId: "1", batchName: "Night run", agentName: "KKB Hindi", status: "running", startedAt: h(20), createdAt: h(21) },
        { batchId: "2", batchName: "Now", agentName: "KKB Hindi", status: "running", startedAt: h(1), createdAt: h(1) },
        { batchId: "3", batchName: "Broke", agentName: "DKB", status: "failed", startedAt: null, createdAt: h(3) },
      ],
      issues: [
        { agent: "DKB Hindi", priority: "Mid", open: "Open", status: "New" },
        { agent: "KKB Hindi", priority: "High", open: "Open", status: "Raised" },
        { agent: "KKB Hindi", priority: "Low", open: "Open", status: "New" },
        { agent: "KKB Hindi", priority: "High", open: "Closed", status: "Closed" },
        { agent: "DKB Hindi", priority: "High", open: "Open", status: "Expected" },
      ],
    });
    expect(needs.map((n) => n.id)).toEqual(["raya-stale", "raya-empty", "batch-3", "batch-1", "issues-KKB Hindi", "sheet-kkb", "issues-DKB Hindi", "batch-2"]);
    expect(needs.find((n) => n.id === "raya-empty")?.title).toBe("Raya returns no calls for 1 bot");
    expect(needs.find((n) => n.id === "issues-KKB Hindi")?.title).toBe("2 open Bot Doctor issues for KKB Hindi, 1 High");
    expect(needs.find((n) => n.id === "batch-1")?.title).toContain("running for 20 h");
  });
  it("flags a Raya sync that never ran", () => {
    expect(rankNeeds({ now: NOW, sync: { lastSuccess: null, agents: [], sheets: [] }, batches: [], issues: [] })[0]?.title).toBe("Raya calls have never synced");
  });
});

describe("istBounds", () => {
  it("turns IST days into an inclusive start and exclusive end", () => {
    expect(istBounds("2026-12-14", "2026-12-14")).toEqual({ gte: "2026-12-13T18:30:00.000Z", lt: "2026-12-14T18:30:00.000Z" });
  });
});
