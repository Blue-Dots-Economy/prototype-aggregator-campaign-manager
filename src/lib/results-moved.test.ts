import { describe, expect, it } from "vitest";
import { moves } from "./results-moved";
import type { AgentRow } from "./results.types";
const bot = (agent: string, calls: number, connected: number, applied = 0): AgentRow => ({ agent, calls, outbound: calls, outConnected: connected, applied, appliedReported: calls, loc: { any: connected, asked: calls } });
describe("Results contribution decomposition", () => {
  it("rate contributions sum to the change within 1e-9", () => {
    const now = [bot("a", 40, 30), bot("b", 60, 12)]; const before = [bot("a", 20, 8), bot("b", 80, 48)];
    for (const move of moves(now, before).filter((m) => m.kind === "rate")) expect(Math.abs(move.drivers.reduce((s, d) => s + d.part, 0) - move.change)).toBeLessThan(1e-9);
  });
  it("a new bot counts against the previous average", () => {
    const move = moves([bot("old", 50, 40), bot("new", 50, 10)], [bot("old", 100, 80)]).find((m) => m.metric === "Connect rate");
    expect(move?.drivers.find((d) => d.agent === "new")?.part).toBeCloseTo(-30, 9); expect(move?.change).toBeCloseTo(-30, 9);
  });
  it("omits a count metric when both periods are zero", () => expect(moves([bot("a", 0, 0)], [bot("a", 0, 0)]).find((m) => m.metric === "Calls")).toBeUndefined());
  it("count parts sum to the total change", () => { const move = moves([bot("a", 20, 10, 4), bot("b", 30, 10, 8)], [bot("a", 10, 5, 1)]).find((m) => m.metric === "Applied"); expect(move?.drivers.reduce((s, d) => s + d.part, 0)).toBe(move?.change); expect(move?.change).toBe(11); });
});
