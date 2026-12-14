import { describe, expect, it } from "vitest";
import { navFor, titleFor } from "./nav";

const paths = (role: Parameters<typeof navFor>[0]) => navFor(role).flatMap((s) => s.items.map((i) => i.to));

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
    expect(paths("ecosystem")).toEqual(["/user-level-analysis", "/", "/results", "/ecosystem-view"]);
  });
  it("titles nested pages from their section", () => {
    expect(titleFor("/campaigns/batch/1")).toBe("Campaigns");
    expect(titleFor("/")).toBe("Campaign overview");
  });
});
