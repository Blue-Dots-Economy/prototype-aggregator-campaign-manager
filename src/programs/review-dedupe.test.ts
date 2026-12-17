import { describe, expect, it } from "vitest";
import { dedupeByCallId } from "./useProgramAggregates";

describe("dedupeByCallId", () => {
  it("keeps the first row per call_id and every row without one", () => {
    const rows = [
      { call_id: "a", n: "1" },
      { call_id: "", n: "2" },
      { call_id: "a", n: "3" },
      { call_id: "", n: "4" },
      { call_id: "b", n: "5" },
    ];
    expect(dedupeByCallId(rows).map((r) => r.n)).toEqual(["1", "2", "4", "5"]);
  });
});
