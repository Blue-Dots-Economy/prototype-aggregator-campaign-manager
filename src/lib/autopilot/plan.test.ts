import { describe, expect, it } from "vitest";
import { assertBuildWindow, capLines, peopleFor, split } from "./plan";

describe("Autopilot list sizing", () => {
  it("uses 240 line-minutes and a 1.5 retry allowance", () => {
    expect(peopleFor(0)).toBe(0);
    expect(peopleFor(1)).toBe(80);
    expect(peopleFor(3)).toBe(240);
    expect(peopleFor(2, 4)).toBe(80);
  });
  it("caps lines by share, eight people per line and actual people", () => {
    expect(capLines(0, 100)).toBe(0);
    expect(capLines(10, 0)).toBe(0);
    expect(capLines(10, 4)).toBe(1);
    expect(capLines(10, 16)).toBe(2);
    expect(capLines(2, 100)).toBe(2);
  });
});

describe("Autopilot proportional line split", () => {
  it("allocates zero lines without hiding rule keys", () => expect(split([{ key: "a", people: 10 }], 0)).toEqual({ a: 0 }));
  it("gives each non-empty rule one line, largest first", () => expect(split([{ key: "a", people: 100 }, { key: "b", people: 50 }, { key: "c", people: 0 }], 2)).toEqual({ a: 1, b: 1, c: 0 }));
  it("shares extra lines proportionally", () => expect(split([{ key: "a", people: 100 }, { key: "b", people: 100 }], 4)).toEqual({ a: 2, b: 2 }));
  it("passes unused lines to the next rule", () => expect(split([{ key: "a", people: 1 }, { key: "b", people: 100 }], 3)).toEqual({ a: 1, b: 2 }));
  it("never exceeds capacity when lines exceed people", () => expect(split([{ key: "a", people: 2 }, { key: "b", people: 1 }], 20)).toEqual({ a: 1, b: 1 }));
});

describe("Autopilot build cutoff", () => {
  it("allows exactly 16:45 IST", () => expect(() => assertBuildWindow("2026-12-14", new Date("2026-12-14T11:15:00Z"))).not.toThrow());
  it("refuses after 16:45 IST", () => expect(() => assertBuildWindow("2026-12-14", new Date("2026-12-14T11:15:01Z"))).toThrow("16:45"));
});
