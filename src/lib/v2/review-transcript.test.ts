import { describe, expect, it } from "vitest";
import { activeTurn, parseTurns } from "./review-transcript";

describe("parseTurns", () => {
  it("reads a JSON array with start times in seconds or mm:ss", () => {
    const raw = JSON.stringify([
      { role: "assistant", content: "Namaste", start: 0.5 },
      { role: "user", content: "Haan", timestamp: "0:04" },
      { role: "user", content: "[CALL CONTEXT] secret" },
    ]);
    expect(parseTurns(raw)).toEqual([
      { speaker: "Bot", text: "Namaste", start: 0.5 },
      { speaker: "Person", text: "Haan", start: 4 },
    ]);
  });
  it("reads plain text lines without times", () => {
    expect(parseTurns("Bot: Hello\nUser: Hi\nthere")).toEqual([
      { speaker: "Bot", text: "Hello" },
      { speaker: "Person", text: "Hi there" },
    ]);
  });
  it("returns nothing for empty input", () => {
    expect(parseTurns("")).toEqual([]);
    expect(parseTurns(undefined)).toEqual([]);
  });
});

describe("activeTurn", () => {
  const turns = [{ speaker: "Bot" as const, text: "a", start: 0 }, { speaker: "Person" as const, text: "b", start: 5 }, { speaker: "Bot" as const, text: "c" }];
  it("picks the last turn that has started", () => {
    expect(activeTurn(turns, 0)).toBe(0);
    expect(activeTurn(turns, 6)).toBe(1);
  });
  it("returns -1 before the first time or when there are no times", () => {
    expect(activeTurn([{ speaker: "Bot", text: "a" }], 3)).toBe(-1);
  });
});
