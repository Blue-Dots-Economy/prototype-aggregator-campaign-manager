import { afterEach, describe, expect, it, vi } from "vitest";
import { readProgram } from "./context";

describe("readProgram", () => {
  afterEach(() => vi.unstubAllGlobals());
  const stored = (v: string | null) => vi.stubGlobal("window", { sessionStorage: { getItem: () => v } });
  it("keeps the picked program after a refresh and ignores anything unknown", () => {
    stored("dkb"); expect(readProgram()).toBe("dkb");
    stored("other"); expect(readProgram()).toBe("kkb");
    stored(null); expect(readProgram()).toBe("kkb");
  });
  it("starts on KKB when storage is not there", () => { expect(readProgram()).toBe("kkb"); });
});
