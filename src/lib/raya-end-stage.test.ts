import { describe, expect, it } from "vitest";
import { END_STAGES, endStage, NO_TRANSCRIPT, resolveEndStage } from "./raya-end-stage";

const turn = (role: string, content: string) => ({ role, content });
const assistants = (count: number) => Array.from({ length: count }, (_, index) => turn("assistant", `Bot ${index}`));

describe("endStage", () => {
  it("derives each of the five stages", () => {
    expect(endStage([turn("user", "Trying to reach you; record your message")], 90)).toBe("voicemail");
    expect(endStage([], 90)).toBe("no_words");
    expect(endStage([turn("user", "I need a job"), ...assistants(2)], 90)).toBe("opening");
    expect(endStage([turn("user", "I need a job"), ...assistants(3)], 59)).toBe("short_talk");
    expect(endStage([turn("user", "I need a job"), ...assistants(3)], 60)).toBe("talk");
    expect(END_STAGES).toEqual(["voicemail", "no_words", "opening", "short_talk", "talk"]);
  });

  it("recognizes Hindi IVR text", () => {
    expect(endStage([turn("user", "उपलब्ध नहीं")], 20)).toBe("voicemail");
  });

  it("treats hello-only replies as no_words and ignores tool messages", () => {
    expect(endStage([
      turn("user", "Hello!"),
      { role: "tool", tool_call_id: "call-1", content: "not available" },
      turn("assistant", "नमस्ते"),
    ], 20)).toBe("no_words");
  });

  it("accepts a JSON string or an already-parsed array", () => {
    const transcript = [turn("user", "Tell me about the job"), ...assistants(3)];
    expect(endStage(transcript, 75)).toBe("talk");
    expect(endStage(JSON.stringify(transcript), 75)).toBe("talk");
  });

  it("returns null for missing, malformed, or non-array transcripts", () => {
    expect(endStage("not json", 20)).toBeNull();
    expect(endStage(null, 20)).toBeNull();
    expect(endStage({ role: "user", content: "hello" }, 20)).toBeNull();
  });

  it("uses unknown only after two hours without a readable transcript", () => {
    const startedAt = "2026-12-14T10:00:00.000Z";
    const startMs = Date.parse(startedAt);
    expect(resolveEndStage(null, 30, startedAt, startMs + 2 * 60 * 60_000)).toBeNull();
    expect(resolveEndStage(null, 30, startedAt, startMs + 2 * 60 * 60_000 + 1)).toBe(NO_TRANSCRIPT);
    expect(resolveEndStage("bad json", 30, startedAt, startMs + 3 * 60 * 60_000, "talk")).toBe("talk");
    expect(resolveEndStage("bad json", 30, startedAt, startMs + 60_000)).toBeNull();
  });
});
