import { describe, expect, it } from "vitest";
import { keepPreviousForKey } from "@/programs/useProgramAggregates";

describe("program-scoped placeholder data", () => {
  const previous = [{ id: "kkb-row" }];

  it("keeps previous rows for another filter in the same program or dataset", () => {
    expect(keepPreviousForKey(previous, { queryKey: ["program-aggregates", "kkb", "KA"] }, "kkb")).toBe(previous);
  });

  it("drops previous rows when the program or dataset changes", () => {
    expect(keepPreviousForKey(previous, { queryKey: ["program-aggregates", "dkb", "KA"] }, "kkb")).toBeUndefined();
    expect(keepPreviousForKey(previous, undefined, "kkb")).toBeUndefined();
  });
});
