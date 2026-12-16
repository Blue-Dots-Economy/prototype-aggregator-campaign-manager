import { describe, expect, it } from "vitest";
import { signedPct, stepText } from "./funnel-step";

describe("stepText", () => {
  it("shows a drop in the same unit", () => {
    expect(stepText(2893, 1999, "don't reach jobs")).toBe("−30.9% don't reach jobs");
  });
  it("shows a rise as a rise, not -0.0%", () => {
    expect(stepText(1999, 2475, "reach high-intent")).toBe("+23.8% vs step above");
  });
  it("shows equal stages as 0.0% without a sign", () => {
    expect(stepText(5, 5, "x")).toBe("0.0% x");
  });
  it("hides the text when the step above is empty", () => {
    expect(stepText(0, 5, "x")).toBeUndefined();
  });
});

describe("signedPct", () => {
  it("signs both directions and never prints -0.0%", () => {
    expect(signedPct(100, 80)).toBe("−20.0%");
    expect(signedPct(100, 120)).toBe("+20.0%");
    expect(signedPct(100000, 100001)).toBe("0.0%");
    expect(signedPct(0, 3)).toBeUndefined();
  });
});
