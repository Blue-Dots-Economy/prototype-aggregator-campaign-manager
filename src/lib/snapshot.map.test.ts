import { describe, expect, it } from "vitest";
import { mapRowForTest } from "./snapshot.functions";

describe("mapRow", () => {
  it("reads h:mm:ss durations and leaves blanks empty", () => {
    expect(mapRowForTest(["call_duration_seconds"], ["0:01:23"]).call_duration_seconds).toBe(83);
    expect(mapRowForTest(["call_duration_seconds"], ["2:05"]).call_duration_seconds).toBe(125);
    expect(mapRowForTest(["call_duration_seconds"], ["45"]).call_duration_seconds).toBe(45);
    expect(Number.isNaN(mapRowForTest(["call_duration_seconds"], [""]).call_duration_seconds)).toBe(true);
  });
  it("falls back to call_status when call_answered is blank", () => {
    expect(mapRowForTest(["call_answered", "call_status"], ["", "Answered"]).call_answered).toBe(true);
    expect(mapRowForTest(["call_answered", "call_status"], ["no", "Answered"]).call_answered).toBe(false);
  });
});
