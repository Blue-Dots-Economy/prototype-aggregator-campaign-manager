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

const PILOT = "gaurav.khandelwal@ekstepplus.org";
const OTHER = "other.admin@example.invalid";
const PILOT_PAGES = ["/results", "/calls", "/bot-doctor", "/tonight", "/tonight/gzb", "/autopilot", "/autopilot/12", "/settings/autopilot", "/data", "/glossary", "/campaigns/batch/b1"];

describe("Pilot-only pages", () => {
  for (const path of PILOT_PAGES) {
    it(`the pilot admin can open ${path}`, () => expect(canAccess("admin", path, PILOT)).toBe(true));
    for (const role of ["admin", "voicera", "jfc", "jfc_readonly", "coordinator", "owner", "ecosystem", "user"] as const) {
      it(`${role} without the pilot email cannot open ${path}`, () => { expect(canAccess(role, path, OTHER)).toBe(false); expect(canAccess(role, path)).toBe(false); });
    }
  }
  it("matches the pilot email regardless of case", () => expect(canAccess("admin", "/results", `  ${PILOT.toUpperCase()} `)).toBe(true));
  it("other admins keep every page that existed before", () => {
    for (const path of ["/", "/user-level-analysis", "/campaigns", "/campaigns/x", "/review", "/launch", "/settings", "/ecosystem-view", "/cm-test"]) expect(canAccess("admin", path, OTHER)).toBe(true);
  });
  it("role rules still apply to the pilot email", () => {
    expect(canAccess("voicera", "/tonight", PILOT)).toBe(false);
    expect(canAccess("coordinator", "/bot-doctor", PILOT)).toBe(false);
  });
});

describe("pilot landing and pilot-only redesign pages", () => {
  const pilot = "gaurav.khandelwal@ekstepplus.org";
  it("sends the pilot to Home and everyone else where they went before", () => {
    expect(landingFor("admin", pilot)).toBe("/home");
    expect(landingFor("admin")).toBe(landingFor("admin", "someone@else.org"));
    expect(landingFor("jfc", pilot)).toBe(landingFor("jfc"));
  });
  it("keeps Home, city and bot pages for the pilot only", () => {
    for (const p of ["/home", "/city/ghaziabad", "/bots", "/bots/abc"]) {
      expect(canAccess("admin", p, pilot)).toBe(true);
      expect(canAccess("admin", p, "someone@else.org")).toBe(false);
    }
  });
});

describe("district partner landing", () => {
  it("opens My Bluedots for JFC and user logins with a district", () => {
    expect(landingFor("jfc", "x@y.org", "Ghaziabad")).toBe("/user-level-analysis");
    expect(landingFor("user", "x@y.org", "Ghaziabad")).toBe("/user-level-analysis");
    expect(landingFor("user", "x@y.org")).toBe("/");
  });
});
