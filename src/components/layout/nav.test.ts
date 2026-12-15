import { describe, expect, it } from "vitest";
import { groupFor, hiddenNavPaths, navFor, navLinkHidden, titleFor } from "./nav";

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
  it("that email gets Home, but no Supply and demand, ATLAS or old overview link", () => {
    const seen = paths("admin", HIDDEN_EMAIL);
    expect(seen).not.toContain("/ecosystem-view");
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
  it("that email reaches Calls overview through the Home tabs, not Campaign overview", () => {
    expect(groupFor("/calls", "admin", HIDDEN_EMAIL)?.tabs?.map((t) => t.to)).toContain("/calls");
    expect(paths("admin", HIDDEN_EMAIL)).not.toContain("/");
  });
  it("everyone else keeps Campaign overview and gets no Calls overview link", () => {
    for (const [role, email] of [["admin", OTHER_ADMIN], ["voicera", undefined], ["coordinator", OTHER_ADMIN]] as const) {
      expect(paths(role, email)).toContain("/");
      expect(paths(role, email)).not.toContain("/calls");
    }
  });
});

describe("pilot nav: 5 groups", () => {
  const P = HIDDEN_EMAIL;
  it("pilot sees exactly the 5 links", () => {
    expect(paths("admin", P)).toEqual(["/home", "/campaigns", "/user-level-analysis", "/bots", "/settings"]);
  });
  it("email case and spaces do not matter", () => {
    expect(paths("admin", `  ${P.toUpperCase()}  `)).toEqual(paths("admin", P));
  });
  it("non-pilot admin nav is unchanged", () => {
    expect(paths("admin", OTHER_ADMIN)).toContain("/");
    expect(paths("admin", OTHER_ADMIN).length).toBeGreaterThan(5);
  });
  it.each([
    ["/bots/agt_123", "/bots"], ["/review/abc", "/bots"], ["/bot-doctor", "/bots"],
    ["/campaigns/batch/9", "/campaigns"], ["/tonight/gzb", "/campaigns"], ["/autopilot/p1", "/campaigns"],
    ["/settings/autopilot", "/settings"], ["/glossary", "/settings"], ["/data", "/settings"],
    ["/city/ghaziabad", "/home"], ["/results", "/home"], ["/calls", "/home"],
  ])("groupFor(%s) is %s", (path, group) => {
    expect(groupFor(path, "admin", P)?.to).toBe(group);
  });
  it("no group for /, /ecosystem-view, /live-jobs, or non-pilots", () => {
    expect(groupFor("/", "admin", P)).toBeNull();
    expect(groupFor("/ecosystem-view", "admin", P)).toBeNull();
    expect(groupFor("/live-jobs", "admin", P)).toBeNull();
    expect(groupFor("/bots", "admin", OTHER_ADMIN)).toBeNull();
  });
  it("tabs a role cannot open are dropped", () => {
    const tabs = groupFor("/campaigns", "coordinator", P)?.tabs?.map((t) => t.to) ?? [];
    expect(tabs).not.toContain("/launch");
    expect(tabs).toContain("/campaigns");
  });
  it("Home tabs are Overview and Full call report; old overview pages stay under Home", () => {
    const home = groupFor("/home", "admin", P);
    expect(home?.tabs).toEqual([{ to: "/home", label: "Overview" }, { to: "/calls", label: "Full call report" }]);
    for (const p of ["/city/ghaziabad", "/results", "/calls"]) expect(groupFor(p, "admin", P)?.to).toBe("/home");
    expect(titleFor("/calls", P)).toBe("Full call report");
  });
  it("titles come from the active tab", () => {
    expect(titleFor("/review", P)).toBe("Call Checker");
    expect(titleFor("/bots/agt_1", P)).toBe("Bots");
    expect(titleFor("/user-level-analysis", P)).toBe("My Bluedots");
  });
});
