import { describe, expect, it } from "vitest";
import { canAccess, isDistrictReadOnly, landingFor } from "@/auth/permissions";
import { assertWritableRole } from "@/auth/write-policy";
import { isGzbPlace, isJfcAreaPlace } from "./district-extras.model";
import { withinSheetScope } from "./campaign-sheet-scope";
import type { CallRow } from "@/programs/data";

describe("HHH and Samadhan roles", () => {
  for (const role of ["hhh", "samadhan"] as const) {
    it(`${role} opens My Bluedots first and reads the district pages`, () => {
      expect(landingFor(role)).toBe("/user-level-analysis");
      expect(canAccess(role, "/user-level-analysis")).toBe(true);
      // Samadhan has My Bluedots only; HHH keeps the campaign pages.
      for (const path of ["/", "/campaigns", "/review"]) expect(canAccess(role, path)).toBe(role !== "samadhan");
    });
    it(`${role} cannot launch or open settings`, () => {
      for (const path of ["/launch", "/settings"]) expect(canAccess(role, path)).toBe(false);
    });
    it(`${role} is read-only`, () => {
      expect(isDistrictReadOnly(role)).toBe(true);
      expect(() => assertWritableRole(role)).toThrow("read-only");
    });
  }
  it("JFC stays writable", () => {
    expect(isDistrictReadOnly("jfc")).toBe(false);
    expect(() => assertWritableRole("jfc")).not.toThrow();
  });
});

describe("JFC area: Ghaziabad and Noida", () => {
  it.each(["Ghaziabad", "Indirapuram", "Noida Sector 62", "Greater Noida", "Gautam Buddh Nagar", "नोएडा", "गाज़ियाबाद"])("%s is in the area", (p) => expect(isJfcAreaPlace(p)).toBe(true));
  it.each(["Lucknow", "Prayagraj", "Hubli", "", null])("%s is outside", (p) => expect(isJfcAreaPlace(p)).toBe(false));
  it("Noida still does not count as Ghaziabad for the Ghaziabad/UP TPA split", () => expect(isGzbPlace("Noida")).toBe(false));
});

describe("Ghaziabad campaign scope", () => {
  const row = (city: string) => ({ city_campaign: city, campaign_date: "2026-12-10", campaign_type: "x" }) as unknown as CallRow;
  it("keeps Ghaziabad rows and drops Hubli rows", async () => {
    const { ghaziabadScope } = await import("./blue-dots-auth.server");
    const scope = ghaziabadScope({ state: "all", cityCampaign: undefined as string | undefined });
    expect(scope).toMatchObject({ state: "GZB", cityCampaign: "Ghaziabad" });
    expect(withinSheetScope(row("Ghaziabad"), scope)).toBe(true);
    expect(withinSheetScope(row("Hubli-Dharwad"), scope)).toBe(false);
  });
  it("counts a Hindi call with no city as Ghaziabad, like the campaign RPCs", async () => {
    const { ghaziabadScope } = await import("./blue-dots-auth.server");
    const scope = ghaziabadScope({ state: "all" });
    const blank = (language: string) => ({ city_campaign: "", language, campaign_date: "2026-12-10", campaign_type: "x" }) as unknown as CallRow;
    expect(withinSheetScope(blank("Hindi"), scope)).toBe(true);
    expect(withinSheetScope(blank("Kannada"), scope)).toBe(false);
    expect(withinSheetScope({ city_campaign: "Samadhan", language: "", campaign_date: "2026-12-10", campaign_type: "x" } as unknown as CallRow, scope)).toBe(true);
  });
});

describe("Ecosystem View is off for UP partner logins", () => {
  it("blocks hhh, samadhan and the Ghaziabad JFC, keeps other JFCs", async () => {
    const { canAccess } = await import("@/auth/permissions");
    expect(canAccess("hhh", "/ecosystem-view")).toBe(false);
    expect(canAccess("samadhan", "/ecosystem-view")).toBe(false);
    expect(canAccess("jfc", "/ecosystem-view", "Ghaziabad")).toBe(false);
    expect(canAccess("jfc", "/ecosystem-view", "GZB")).toBe(false);
    expect(canAccess("jfc", "/ecosystem-view", "UP")).toBe(true);
    expect(canAccess("jfc", "/ecosystem-view", "Hubli-Dharwad")).toBe(true);
    expect(canAccess("jfc", "/ecosystem-view", null)).toBe(true);
    expect(canAccess("jfc", "/campaigns", "Ghaziabad")).toBe(true);
  });
});
