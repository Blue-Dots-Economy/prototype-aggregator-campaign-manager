import { describe, it, expect } from "vitest";
import { canAccess, landingFor } from "./permissions";
import { assertWritableRole } from "./write-policy";
describe("read-only JFC", () => {
  for (const path of ["/user-level-analysis", "/", "/campaigns", "/review", "/ecosystem-view", "/review/call-123"]) {
    it(`can read ${path}`, () => expect(canAccess("jfc_readonly", path)).toBe(true));
  }
  for (const path of ["/launch", "/cm-test"]) {
    it(`cannot open ${path}`, () => expect(canAccess("jfc_readonly", path)).toBe(false));
    it(`preserves JFC access to ${path}`, () => expect(canAccess("jfc", path)).toBe(true));
  }
  for (const path of ["/campaign-requests", "/request-campaign"]) {
    it(`no role can open ${path}`, () => {
      for (const role of ["jfc", "jfc_readonly", "coordinator", "owner", "ecosystem", "user"] as const) {
        expect(canAccess(role, path)).toBe(false);
      }
    });
  }
  it("lands on My Blue Dots", () => expect(landingFor("jfc_readonly")).toBe("/user-level-analysis"));
  it("cannot write", () => expect(() => assertWritableRole("jfc_readonly")).toThrow("read-only"));
  it("requires a verified role", () => expect(() => assertWritableRole(null)).toThrow());
  it("preserves JFC writes", () => expect(() => assertWritableRole("jfc")).not.toThrow());
});
describe("VoiceEra access", () => {
  for (const path of ["/", "/review", "/review/call-123"]) {
    it(`can read ${path}`, () => expect(canAccess("voicera", path)).toBe(true));
  }
  for (const path of ["/campaigns", "/user-level-analysis", "/ecosystem-view", "/launch", "/settings", "/cm-test"]) {
    it(`cannot open ${path}`, () => expect(canAccess("voicera", path)).toBe(false));
  }
  it("lands on Overview", () => expect(landingFor("voicera")).toBe("/"));
  it("cannot submit or modify content", () => expect(() => assertWritableRole("voicera")).toThrow("read-only"));
});

describe("Bot Doctor role access", () => {
  for (const role of ["admin", "jfc", "jfc_readonly"] as const) it(`${role} can open Bot Doctor`, () => expect(canAccess(role, "/bot-doctor")).toBe(true));
  for (const role of ["voicera", "coordinator", "owner", "ecosystem", "user"] as const) it(`${role} cannot open Bot Doctor`, () => expect(canAccess(role, "/bot-doctor")).toBe(false));
});

describe("Autopilot Phase A is admin-only", () => {
  for (const path of ["/tonight", "/tonight/gzb", "/settings/autopilot", "/autopilot", "/autopilot/12"]) {
    it(`admin can open ${path}`, () => expect(canAccess("admin", path)).toBe(true));
    for (const role of ["voicera", "jfc", "jfc_readonly", "coordinator", "owner", "ecosystem", "user"] as const) {
      it(`${role} cannot open ${path}`, () => expect(canAccess(role, path)).toBe(false));
    }
  }
});

describe("Results access is additive", () => {
  for (const role of ["admin", "voicera", "jfc", "jfc_readonly", "coordinator", "owner", "ecosystem", "user"] as const) {
    it(`${role} retains Overview and gains Results`, () => { expect(canAccess(role, "/")).toBe(true); expect(canAccess(role, "/results")).toBe(true); expect(canAccess(role, "/unrelated")).toBe(role === "admin"); });
  }
  it("still denies unsigned visitors both pages", () => { expect(canAccess(undefined, "/")).toBe(false); expect(canAccess(undefined, "/results")).toBe(false); });
});
