import { describe, expect, it } from "vitest";
import { callRowsRegion, checkReviewFields } from "./review-fields";

describe("checkReviewFields", () => {
  const ok = { overall_rating: 4, quantitative_issues: "Latency Issue, Flow Broken", reviewer_notes: "fine" };
  it("accepts a normal review", () => {
    expect(checkReviewFields(ok)).toBeNull();
  });
  it("refuses a rating outside 1 to 5 or not whole", () => {
    expect(checkReviewFields({ ...ok, overall_rating: 0 })).toBe("Rating must be a whole number from 1 to 5.");
    expect(checkReviewFields({ ...ok, overall_rating: 4.5 })).toBe("Rating must be a whole number from 1 to 5.");
  });
  it("refuses unknown issues", () => {
    expect(checkReviewFields({ ...ok, quantitative_issues: "Latency Issue, <script>" })).toBe("Unknown issue: <script>");
  });
  it("refuses notes over 500 characters", () => {
    expect(checkReviewFields({ ...ok, reviewer_notes: "x".repeat(501) })).toBe("Notes can be at most 500 characters.");
  });
});

describe("callRowsRegion", () => {
  it("reads Hubli-Dharwad calls from the KA project", () => {
    expect(callRowsRegion("Hubli-Dharwad")).toBe("KA");
    expect(callRowsRegion("Ghaziabad")).toBeUndefined();
    expect(callRowsRegion(null)).toBeUndefined();
  });
});
