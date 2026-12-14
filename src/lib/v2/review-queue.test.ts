import { describe, expect, it } from "vitest";
import { isReviewable, pickNext, queuePages } from "./review-queue";

describe("queuePages", () => {
  it("walks from the newest rows back to the first", () => {
    expect(queuePages(450, 200)).toEqual([
      { offset: 250, limit: 200 },
      { offset: 50, limit: 200 },
      { offset: 0, limit: 50 },
    ]);
  });
  it("handles an exact multiple and an empty table", () => {
    expect(queuePages(400, 200)).toEqual([{ offset: 200, limit: 200 }, { offset: 0, limit: 200 }]);
    expect(queuePages(0, 200)).toEqual([]);
  });
});

describe("isReviewable", () => {
  it("drops calls nobody picked up", () => {
    expect(isReviewable({ call_outcome: "Unanswered" })).toBe(false);
    expect(isReviewable({ call_outcome: " not dialled (batch incomplete) " })).toBe(false);
    expect(isReviewable({ call_outcome: "completed" })).toBe(true);
  });
});

describe("pickNext", () => {
  const rows = [
    { call_id: "a", call_outcome: "completed" },
    { call_id: "b", call_outcome: "completed" },
    { call_id: "c", call_outcome: "no answer" },
  ];
  it("takes the newest reviewable call in the page (last row)", () => {
    expect(pickNext(rows, new Set(), new Set())?.call_id).toBe("b");
  });
  it("skips calls already reviewed or passed this session", () => {
    expect(pickNext(rows, new Set(["b"]), new Set())?.call_id).toBe("a");
    expect(pickNext(rows, new Set(), new Set(["b"]))?.call_id).toBe("a");
    expect(pickNext(rows, new Set(["a"]), new Set(["b"]))).toBeUndefined();
  });
  it("falls back to job_id when a call has no call_id", () => {
    expect(pickNext([{ call_id: "", job_id: "j1", call_outcome: "completed" }], new Set(["j1"]), new Set())).toBeUndefined();
  });
});
