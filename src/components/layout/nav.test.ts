import { describe, expect, it } from "vitest";
import { hiddenNavPaths, navFor, navLinkHidden, titleFor } from "./nav";

const paths = (role: Parameters<typeof navFor>[0], email?: string | null) =>
  navFor(role, email).flatMap((s) => s.items.map((i) => i.to));

const HIDDEN_EMAIL = "gaurav.khandelwal@ekstepplus.org";
const OTHER_ADMIN = "someone.else@ekstepplus.org";

describe("navFor", () => {
  it("voicera sees only the overview and call review", () => {
    expect(paths("voicera")).toEqual(["/", "/review"]);
  });
  it("launch is only for admin and jfc", () => {
    expect(paths("admin")).toContain("/launch");
    expect(paths("jfc")).toContain("/launch");
    expect(paths("jfc_readonly")).not.toContain("/launch");
    expect(paths("coordinator")).not.toContain("/launch");
  });
  it("hides pages a role cannot open", () => {
    expect(paths("coordinator")).not.toContain("/settings");
    expect(paths("ecosystem")).toEqual(["/user-level-analysis", "/ecosystem-view", "/"]);
  });
  it("titles nested pages from their section", () => {
    expect(titleFor("/campaigns/batch/1")).toBe("Campaigns");
    expect(titleFor("/")).toBe("Campaign overview");
  });
});

describe("nav links hidden for one person", () => {
  it("that email gets Supply and demand and Home, but no ATLAS or old overview link", () => {
    const seen = paths("admin", HIDDEN_EMAIL);
    expect(seen).toContain("/ecosystem-view");
    expect(seen).toContain("/home");
    expect(seen).not.toContain("/");
    expect(navLinkHidden(HIDDEN_EMAIL, "/atlas")).toBe(true);
    expect(hiddenNavPaths(HIDDEN_EMAIL)).toEqual(["/atlas", "/"]);
  });
  it("matches the email regardless of case or surrounding spaces", () => {
    const seen = paths("admin", `  ${HIDDEN_EMAIL.toUpperCase()}  `);
    expect(seen).not.toContain("/");
    expect(navLinkHidden(`  ${HIDDEN_EMAIL.toUpperCase()}  `, "/atlas")).toBe(true);
  });
  it("another admin still sees both links", () => {
    expect(paths("admin", OTHER_ADMIN)).toContain("/ecosystem-view");
    expect(navLinkHidden(OTHER_ADMIN, "/atlas")).toBe(false);
  });
  it("the ecosystem role still gets Ecosystem view", () => {
    expect(paths("ecosystem", OTHER_ADMIN)).toContain("/ecosystem-view");
    expect(navLinkHidden(OTHER_ADMIN, "/ecosystem-view")).toBe(false);
  });
  it("nobody without an email has links hidden", () => {
    expect(hiddenNavPaths(undefined)).toEqual([]);
    expect(paths("admin", undefined)).toContain("/ecosystem-view");
  });
});

describe("calls overview replaces campaign overview for one person", () => {
  it("that email sees Calls overview and not Campaign overview", () => {
    const seen = paths("admin", HIDDEN_EMAIL);
    expect(seen).toContain("/calls");
    expect(seen).not.toContain("/");
  });
  it("everyone else keeps Campaign overview and gets no Calls overview link", () => {
    for (const [role, email] of [["admin", OTHER_ADMIN], ["voicera", undefined], ["coordinator", OTHER_ADMIN]] as const) {
      expect(paths(role, email)).toContain("/");
      expect(paths(role, email)).not.toContain("/calls");
    }
  });
});
