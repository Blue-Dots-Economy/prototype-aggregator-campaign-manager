import { describe, expect, it } from "vitest";
import { cycleStart, heldOut, holdoutBucket } from "./holdout";

describe("Autopilot fixed holdout cycles", () => {
  it("starts at the epoch and changes every 15 days", () => {
    expect(cycleStart("2026-11-18")).toBe("2026-11-18");
    expect(cycleStart("2026-12-02")).toBe("2026-11-18");
    expect(cycleStart("2026-12-03")).toBe("2026-12-03");
    expect(cycleStart("2026-12-14")).toBe("2026-12-03");
  });
  it("matches SQL bit(32) hash buckets on checked values", () => {
    expect(holdoutBucket("9876543210", "2026-11-18")).toBe(9);
    expect(holdoutBucket("9000000001", "2026-12-03")).toBe(2);
    expect(holdoutBucket("6123456789", "2026-12-14")).toBe(5);
    expect(holdoutBucket("9999999999", "2026-11-18")).toBe(0);
  });
  it("holds exactly bucket zero and is stable within a cycle", () => {
    expect(heldOut("9999999999", "2026-11-18")).toBe(true);
    expect(heldOut("9999999999", "2026-11-18")).toBe(true);
    expect(heldOut("9876543210", "2026-11-18")).toBe(false);
  });
});
