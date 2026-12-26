import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/snapshot.functions", () => ({}));
vi.mock("@/lib/review.functions", () => ({}));
vi.mock("@/auth/context", () => ({ useAuth: () => ({}) }));
import { isCallRowsQueryKey } from "./useProgramAggregates";

describe("isCallRowsQueryKey", () => {
  it("refreshes campaign-data and review queries after a sync", () => {
    for (const k of ["program-aggregates", "campaign-list", "kkb-drop-analysis", "dkb-drop-analysis", "funnel-durations", "kkb-call-outcomes", "review-calls", "review-map", "review-call", "pilot-calls", "bot-doctor-campaign"]) {
      expect(isCallRowsQueryKey([k, "kkb"])).toBe(true);
    }
  });
  it("leaves unrelated heavy reads alone", () => {
    for (const k of ["my-blue-dots-live", "live-blue-dots", "app-users", "atlas", "north-star"]) {
      expect(isCallRowsQueryKey([k])).toBe(false);
    }
    expect(isCallRowsQueryKey([])).toBe(false);
  });
});
