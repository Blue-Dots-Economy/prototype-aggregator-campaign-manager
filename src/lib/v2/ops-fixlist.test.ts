import { describe, expect, it } from "vitest";
import { beforeAfter, groupByBot } from "./ops-fixlist";

const row = (agent: string, priority: "High" | "Mid" | "Low", status = "New", extra: object = {}) =>
  ({ agent, priority, status, calls: 1, of: 10, ...extra }) as never;

describe("groupByBot", () => {
  it("puts bots with the most open High issues first and High rows first inside a bot", () => {
    const groups = groupByBot([row("A", "Low"), row("B", "High"), row("A", "High", "Closed"), row("B", "Mid"), row("B", "High")]);
    expect(groups.map((g) => g.bot)).toEqual(["B", "A"]);
    expect(groups[0]!.rows.map((r: { priority: string }) => r.priority)).toEqual(["High", "High", "Mid"]);
    expect(groups[0]!.openHigh).toBe(2);
    expect(groups[1]!.openHigh).toBe(0);
  });
});

describe("beforeAfter", () => {
  const history = [
    { batchId: "1", name: null, day: "2026-12-01", calls: 12, of: 80, verdict: "Fail" },
    { batchId: "2", name: null, day: "2026-12-05", calls: 10, of: 70, verdict: "Fail" },
    { batchId: "3", name: null, day: "2026-12-09", calls: 0, of: 95, verdict: "Clear" },
  ];
  it("compares the last campaign before the fix day with the first one from it", () => {
    expect(beforeAfter({ fixedOn: "2026-12-08", history } as never)).toEqual({
      before: { calls: 10, of: 70 }, after: { calls: 0, of: 95 },
    });
  });
  it("has no after until a campaign ran from the fix day", () => {
    expect(beforeAfter({ fixedOn: "2026-12-10", history } as never)).toEqual({ before: { calls: 0, of: 95 }, after: null });
  });
  it("is null when no fix shipped", () => {
    expect(beforeAfter({ fixedOn: null, history } as never)).toBeNull();
  });
});
