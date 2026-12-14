import { describe, expect, it } from "vitest";
import { cityBySlug, cityCalls, gapLevel, supplyByRole } from "./city-rollup";
import { emptyMetrics } from "@/lib/results.model";
import type { ResultsAgent } from "@/lib/results.types";

const agent = (id: string, city: "gzb" | "hubli", program: "kkb" | "dkb", calls: number, connected: number, applied: number): ResultsAgent =>
  ({ ...emptyMetrics(), agent_id: id, agent_name: id, program, city, calls, connected, applied, counts: { Applied: applied } });

describe("cityBySlug", () => {
  it("knows the two cities and nothing else", () => {
    expect(cityBySlug("ghaziabad")?.code).toBe("gzb");
    expect(cityBySlug("hubli-dharwad")?.instance).toBe("KA");
    expect(cityBySlug("ghaziabad")?.other).toBe("hubli-dharwad");
    expect(cityBySlug("belgavi")).toBeNull();
  });
});

describe("cityCalls", () => {
  it("adds up one city's bots, with answered leaving voicemail out", () => {
    const agents = [agent("a", "gzb", "kkb", 100, 50, 5), agent("b", "gzb", "dkb", 40, 20, 0), agent("c", "hubli", "kkb", 70, 30, 2)];
    const r = cityCalls(agents, { a: 10, b: 0, c: 5 }, "gzb");
    expect(r).toMatchObject({ calls: 140, answered: 60, bots: 2 });
    expect(r.kkb.calls).toBe(100);
    expect(r.kkb.answered).toBe(40);
    expect(r.dkb.answered).toBe(20);
    expect(r.kkb.metrics.counts.Applied).toBe(5);
  });
});

describe("supplyByRole", () => {
  it("adds open jobs up by role, biggest gap first, closed jobs out", () => {
    const rows = supplyByRole([
      { title: "Welder", current_openings: 10, applications: 2, status: "open" },
      { title: "welder ", current_openings: 2, applications: 0, status: "open" },
      { title: "Helper", current_openings: 3, applications: 3, status: "open" },
      { title: "Driver", current_openings: 9, applications: 0, status: "closed" },
    ]);
    expect(rows).toEqual([
      { role: "Welder", jobs: 2, openings: 12, applications: 2, gap: 10, level: "Supply gap" },
      { role: "Helper", jobs: 1, openings: 3, applications: 3, gap: 0, level: "Good supply" },
    ]);
  });
  it("uses the glossary gap levels", () => {
    expect([5, 3, 1, 0].map(gapLevel)).toEqual(["Supply gap", "Borderline", "Balanced", "Good supply"]);
  });
});
