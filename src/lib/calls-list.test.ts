import { describe, expect, it } from "vitest";
import { validateCallsInput } from "./calls-list.functions";

describe("validateCallsInput", () => {
  const ok = { program: "kkb", city: "Ghaziabad", from: "2026-12-01", to: "2026-12-16" } as const;
  it("fills defaults and clamps the offset", () => {
    expect(validateCallsInput({ ...ok })).toEqual({ ...ok, status: "all", offset: 0 });
    expect(validateCallsInput({ ...ok, offset: -5 }).offset).toBe(0);
    expect(validateCallsInput({ ...ok, offset: 10_000_000 }).offset).toBe(100_000);
  });
  it("rejects bad program, city, dates and status", () => {
    expect(() => validateCallsInput({ ...ok, program: "x" as never })).toThrow("Invalid program");
    expect(() => validateCallsInput({ ...ok, city: "Delhi" as never })).toThrow("Invalid city");
    expect(() => validateCallsInput({ ...ok, from: "2026-12-17" })).toThrow("Invalid dates");
    expect(() => validateCallsInput({ ...ok, status: "x" as never })).toThrow("Invalid status");
  });
});

