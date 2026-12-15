import { describe, expect, it, vi } from "vitest";
import { revealFrom } from "./sign-in-reveal";

describe("revealFrom", () => {
  it("goes straight on when there is no button to grow from", async () => {
    const go = vi.fn();
    await revealFrom(null, go);
    expect(go).toHaveBeenCalledTimes(1);
  });
});
