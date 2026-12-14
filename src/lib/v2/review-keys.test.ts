import { describe, expect, it } from "vitest";
import { keyAction } from "./review-keys";

describe("keyAction", () => {
  it("maps space, enter, s and escape", () => {
    expect(keyAction(" ", false, 10)).toEqual({ type: "play" });
    expect(keyAction("Enter", false, 10)).toEqual({ type: "submit" });
    expect(keyAction("s", false, 10)).toEqual({ type: "skip" });
    expect(keyAction("Escape", true, 10)).toEqual({ type: "cancel" });
  });
  it("toggles issues 1-9 and 0 for the tenth", () => {
    expect(keyAction("1", false, 10)).toEqual({ type: "issue", index: 0 });
    expect(keyAction("9", false, 10)).toEqual({ type: "issue", index: 8 });
    expect(keyAction("0", false, 10)).toEqual({ type: "issue", index: 9 });
    expect(keyAction("0", false, 9)).toBeNull();
  });
  it("r starts rating mode, then 1-5 sets the rating", () => {
    expect(keyAction("r", false, 10)).toEqual({ type: "rate-mode" });
    expect(keyAction("4", true, 10)).toEqual({ type: "rate", value: 4 });
    expect(keyAction("7", true, 10)).toEqual({ type: "cancel" });
  });
  it("ignores other keys", () => {
    expect(keyAction("x", false, 10)).toBeNull();
  });
});
