import { describe, expect, it } from "vitest";
import { checkLaunchCapacity } from "./launch-safety";

describe("checkLaunchCapacity", () => {
  it("allows a launch that fits in the free lines", () => {
    expect(checkLaunchCapacity(5, { used: 12, partial: false })).toEqual({ ok: true });
    expect(checkLaunchCapacity(8, { used: 12, partial: false })).toEqual({ ok: true });
  });
  it("refuses a launch that would go over the cap", () => {
    expect(checkLaunchCapacity(9, { used: 12, partial: false })).toEqual({ ok: false, reason: "Only 8 of 20 lines are free right now." });
  });
  it("refuses when Raya usage could not be read", () => {
    expect(checkLaunchCapacity(5, { used: 0, partial: true })).toEqual({ ok: false, reason: "Could not check lines in use on Raya. Try again in a minute." });
  });
  it("refuses a line count that is not a whole number from 1 to 20", () => {
    expect(checkLaunchCapacity(0, { used: 0, partial: false }).ok).toBe(false);
    expect(checkLaunchCapacity(2.5, { used: 0, partial: false }).ok).toBe(false);
    expect(checkLaunchCapacity(21, { used: 0, partial: false })).toEqual({ ok: false, reason: "Lines must be a whole number from 1 to 20." });
  });
});
