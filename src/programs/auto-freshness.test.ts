import { describe, expect, it } from "vitest";
import { shouldAutoSync } from "./useProgramAggregates";

const HOUR = 60 * 60_000;
const now = Date.parse("2026-12-15T10:00:00Z");

describe("shouldAutoSync", () => {
  it("waits until the snapshot has loaded", () => {
    expect(shouldAutoSync(null, false, now, HOUR)).toBe(false);
    expect(shouldAutoSync(undefined, false, now, HOUR)).toBe(false);
  });
  it("syncs when loaded and never synced or stale", () => {
    expect(shouldAutoSync(null, true, now, HOUR)).toBe(true);
    expect(shouldAutoSync("2026-12-15T08:00:00Z", true, now, HOUR)).toBe(true);
  });
  it("does not sync a fresh snapshot", () => {
    expect(shouldAutoSync("2026-12-15T09:30:00Z", true, now, HOUR)).toBe(false);
  });
});
