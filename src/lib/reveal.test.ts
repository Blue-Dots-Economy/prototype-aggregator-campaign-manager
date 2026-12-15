import { describe, expect, it, vi } from "vitest";
import { revealFrom } from "./reveal";

describe("revealFrom", () => {
  it("goes straight on when there is no button to grow from", async () => {
    const go = vi.fn(async () => {});
    await revealFrom(null, go);
    expect(go).toHaveBeenCalledTimes(1);
  });
});
