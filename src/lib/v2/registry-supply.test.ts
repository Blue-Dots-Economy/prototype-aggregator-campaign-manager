import { describe, expect, it } from "vitest";
import { isVagueRole, normRole, rankGaps, ratioGapLevel, readingLine } from "./registry-supply";

describe("normRole", () => {
  it("lowercases, trims and collapses punctuation", () => {
    expect(normRole("  CNC  Operator. ")).toBe("cnc operator");
    expect(normRole("—")).toBe("");
    expect(normRole(null)).toBe("");
  });
});

describe("isVagueRole", () => {
  it("flags empty, helper, other and similar", () => {
    for (const r of ["", "—", "Helper", "others", "General Helper", "any", "Worker"]) expect(isVagueRole(r)).toBe(true);
  });
  it("keeps specific roles", () => {
    for (const r of ["CNC operator", "Welder helper fitter", "Delivery boy"]) expect(isVagueRole(r)).toBe(false);
  });
});

describe("ratioGapLevel", () => {
  it("grades seekers per opening", () => {
    expect(ratioGapLevel(0.5)).toBe("Supply gap");
    expect(ratioGapLevel(1)).toBe("Borderline");
    expect(ratioGapLevel(2)).toBe("Balanced");
    expect(ratioGapLevel(5)).toBe("Good supply");
    expect(ratioGapLevel(10)).toBe("Excellent");
  });
});

const job = (title: string, area: string, openings: number, status: "open" | "closed" = "open") => ({ title, area, current_openings: openings, status });

describe("rankGaps", () => {
  it("groups open jobs by role, ranks the fewest seekers per opening first", () => {
    const rows = rankGaps(
      [job("Welder", "Sahibabad", 10), job("welder", "Loni", 10), job("Driver", "Loni", 4), job("Packer", "Loni", 5, "closed"), job("Cook", "Loni", 0)],
      { welder: 5, driver: 40, packer: 100 },
    );
    expect(rows.map((r) => r.role)).toEqual(["Welder", "Driver"]);
    expect(rows[0]).toMatchObject({ openings: 20, seekers: 5, ratio: 0.25, level: "Supply gap", areas: ["Loni", "Sahibabad"], vague: false });
    expect(rows[1]).toMatchObject({ openings: 4, seekers: 40, ratio: 10, level: "Excellent" });
  });
  it("puts vague roles after specific ones at equal ratio and flags them", () => {
    const rows = rankGaps([job("Helper", "—", 5), job("Fitter", "—", 5)], {});
    expect(rows.map((r) => [r.role, r.vague, r.areas])).toEqual([["Fitter", false, []], ["Helper", true, []]]);
  });
});

describe("readingLine", () => {
  it("names the biggest specific gap", () => {
    const rows = rankGaps([job("Helper", "Loni", 50), job("Welder", "Sahibabad", 10)], { welder: 5 });
    expect(readingLine(rows)).toBe("Biggest gap: Welder in Sahibabad, 0.5 seekers per opening (5 seekers for 10 open positions).");
  });
  it("says so when there are no open positions", () => {
    expect(readingLine([])).toBe("No open positions in this source.");
  });
});
