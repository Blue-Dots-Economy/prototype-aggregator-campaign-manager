import { describe, it, expect } from "vitest";
import { canAccess, landingFor, isResultsPilot, isResultsPilotRoute } from "./permissions";
import { assertWritableRole } from "./write-policy";
describe("read-only JFC", () => {
  for (const path of ["/user-level-analysis", "/campaigns", "/review", "/ecosystem-view", "/review/call-123"]) {
    it(`can read ${path}`, () => expect(canAccess("jfc_readonly", path)).toBe(true));
  }
  for (const path of ["/launch"]) {
    it(`cannot open ${path}`, () => expect(canAccess("jfc_readonly", path)).toBe(false));
    it(`blocks JFC access to ${path}`, () => expect(canAccess("jfc", path)).toBe(false));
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
  for (const path of ["/review", "/review/call-123"]) {
    it(`can read ${path}`, () => expect(canAccess("voicera", path)).toBe(true));
  }
  for (const path of ["/campaigns", "/user-level-analysis", "/ecosystem-view", "/launch", "/settings"]) {
    it(`cannot open ${path}`, () => expect(canAccess("voicera", path)).toBe(false));
  }
  it("lands on call review", () => expect(landingFor("voicera")).toBe("/review"));
  it("cannot submit or modify content", () => expect(() => assertWritableRole("voicera")).toThrow("read-only"));
});

describe("removed pilot pages", () => {
  it("no role opens the old pilot pages", () => {
    for (const path of ["/home", "/results", "/bot-doctor", "/tonight", "/autopilot", "/data", "/glossary"]) {
      for (const role of ["voicera", "jfc", "jfc_readonly", "coordinator", "owner", "ecosystem", "user"] as const) expect(canAccess(role, path)).toBe(false);
    }
  });
  it("admin keeps every page", () => {
    for (const path of ["/user-level-analysis", "/campaigns", "/campaigns/x", "/review", "/launch", "/settings", "/ecosystem-view"]) expect(canAccess("admin", path)).toBe(true);
  });
});

describe("Campaign Overview is switched off", () => {
  it("no login opens / and no landing page is /", () => {
    for (const role of ["admin", "voicera", "jfc", "jfc_readonly", "hhh", "samadhan", "coordinator", "owner", "ecosystem", "user"] as const) {
      expect(canAccess(role, "/")).toBe(false);
      expect(landingFor(role)).not.toBe("/");
    }
  });
});

describe("district partner landing", () => {
  it("opens My Bluedots for JFC and user logins with a district", () => {
    expect(landingFor("jfc", "Ghaziabad")).toBe("/user-level-analysis");
    expect(landingFor("user", "Ghaziabad")).toBe("/user-level-analysis");
    expect(landingFor("user")).toBe("/user-level-analysis");
  });
});

describe("Results pilot page", () => {
  it("only the pilot email opens /results", () => {
    expect(isResultsPilotRoute("/results")).toBe(true);
    expect(isResultsPilotRoute("/resultsx")).toBe(false);
    expect(isResultsPilot(" Gaurav.Khandelwal@ekstepplus.org ")).toBe(true);
    expect(isResultsPilot("someone@example.org")).toBe(false);
    expect(isResultsPilot(null)).toBe(false);
    expect(landingFor("admin", null, "gaurav.khandelwal@ekstepplus.org")).toBe("/results");
    expect(landingFor("admin", null, "a@b.org")).toBe("/user-level-analysis");
  });
});
