import { describe, expect, it } from "vitest";
import { defaultCampaignRules, isScheduledCity, masterRegion, SCHEDULED_CITIES, weekdayIst } from "./model";
import { validateCampaignRules } from "./settings.server";

const agents = [
  { agent_id: "live-hi", name: "KKB Slim Hindi", program: "kkb" },
  { agent_id: "live-ka", name: "KKB Slim Kannada", program: "kkb" },
  { agent_id: "live-employer", name: "DKB Hindi", program: "dkb" },
  { agent_id: "unknown", name: "Unassigned language", program: "kkb" },
];

describe("Autopilot source defaults", () => {
  it("derives cities, weekdays and audiences from registered bots, not hard-coded IDs", () => {
    const rules = defaultCampaignRules(agents);
    expect(rules.map((rule) => [rule.agentId, rule.city, rule.weekdays])).toEqual([
      ["live-employer", "gzb", [1]],
      ["live-hi", "gzb", [1, 2, 3, 4, 5, 6]],
      ["live-ka", "hubli", [1, 2, 3, 4, 5, 6]],
    ]);
    expect(rules.find((rule) => rule.agentId === "live-employer")?.audience).toBe("employers");
    expect(rules.some((rule) => rule.agentId === "unknown")).toBe(false);
  });
  it("keeps saved Hubli rules available but excludes them from scheduled builds", () => {
    const rules = defaultCampaignRules(agents);
    expect(rules.some((rule) => rule.city === "hubli")).toBe(true);
    expect(SCHEDULED_CITIES).toEqual(["gzb"]);
    expect(rules.filter((rule) => isScheduledCity(rule.city)).map((rule) => rule.agentId)).toEqual(["live-employer", "live-hi"]);
    expect(isScheduledCity("hubli")).toBe(false);
  });
  it("maps editable source defaults to confirmed source region labels", () => {
    expect(masterRegion("gzb")).toBe("Ghaziabad");
    expect(masterRegion("hubli")).toBe("Hubli-Dharwad");
    expect(masterRegion("Custom")).toBe("Custom");
  });
  it("uses Monday=1 in IST", () => {
    expect(weekdayIst("2026-12-14")).toBe(1);
    expect(weekdayIst("2026-12-20")).toBe(7);
  });
  it("rejects an unregistered bot or a mismatched program", () => {
    const base = { city: "gzb" as const, agentId: "live-hi", program: "kkb" as const, region: "gzb", weekdays: [1] };
    expect(validateCampaignRules([base], agents)[0]?.agentName).toBe("KKB Slim Hindi");
    expect(validateCampaignRules([{ ...base, agentName: "Derived display name", audience: "seekers" }], agents)[0]?.agentName).toBe("KKB Slim Hindi");
    expect(() => validateCampaignRules([{ ...base, agentId: "another-app-id" }], agents)).toThrow("registered");
    expect(() => validateCampaignRules([{ ...base, program: "dkb" }], agents)).toThrow("matching");
  });
});
