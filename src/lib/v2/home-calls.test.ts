import { describe, expect, it } from "vitest";
import { emptyMetrics } from "@/lib/results.model";
import type { ResultsAgent } from "@/lib/results.types";
import { homeCalls } from "./home-calls";

const agent = (o: Partial<ResultsAgent> & Pick<ResultsAgent, "agent_id" | "program" | "city">): ResultsAgent => ({ ...emptyMetrics(), agent_name: o.agent_id, ...o });
const AGENTS = [
  agent({ agent_id: "k1", program: "kkb", city: "gzb", calls: 100, connected: 40, applied: 7 }),
  agent({ agent_id: "d1", program: "dkb", city: "gzb", calls: 50, connected: 20, counts: { "New job posted": 3 } }),
  agent({ agent_id: "k2", program: "kkb", city: "hubli", calls: 30, connected: 10, applied: 2 }),
];

describe("homeCalls", () => {
  it("adds up both cities", () => {
    expect(homeCalls(AGENTS, { k1: 5 }, ["gzb", "hubli"])).toEqual({ calls: 180, answered: 65, applied: 9, newJobs: 3 });
  });
  it("counts only the chosen city", () => {
    expect(homeCalls(AGENTS, {}, ["hubli"])).toEqual({ calls: 30, answered: 10, applied: 2, newJobs: 0 });
  });
  it("all cities (null) also counts bots with no city, like the Results page", () => {
    const unmapped = agent({ agent_id: "u", program: "kkb", city: null, calls: 20, connected: 5, applied: 1 });
    expect(homeCalls([...AGENTS, unmapped], { k1: 5 }, null)).toEqual({ calls: 200, answered: 70, applied: 10, newJobs: 3 });
  });
  it("is all zero with no calls", () => {
    expect(homeCalls([], {}, ["gzb", "hubli"])).toEqual({ calls: 0, answered: 0, applied: 0, newJobs: 0 });
  });
  it("never counts negative answered calls", () => {
    expect(homeCalls([agent({ agent_id: "x", program: "kkb", city: "gzb", calls: 4, connected: 3 })], { x: 5 }, ["gzb"]).answered).toBe(0);
  });
});
