import { describe, expect, it } from "vitest";
import { fitHeight } from "./use-fit-screen";

describe("fitHeight", () => {
  it("fills the screen below the page's top, less the bottom padding", () => {
    expect(fitHeight({ matches: true, innerHeight: 900, top: 64, paddingBottom: 16 })).toBe(820);
  });
  it("is off on phones and short windows (the page scrolls as before)", () => {
    expect(fitHeight({ matches: false, innerHeight: 900, top: 64, paddingBottom: 16 })).toBeNull();
  });
  it("never goes below the floor, so a cramped window scrolls instead of squashing the table", () => {
    expect(fitHeight({ matches: true, innerHeight: 600, top: 64, paddingBottom: 16 })).toBe(560);
  });
});
