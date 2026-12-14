import { describe, expect, it } from "vitest";
import { agentCity, FALLBACK_CITY_IDS } from "./results-cities";
describe("Results cities", () => {
  it("the nine fallback IDs are unique and belong to exactly one city", () => { const ids = [...FALLBACK_CITY_IDS.gzb, ...FALLBACK_CITY_IDS.hubli]; expect(ids).toHaveLength(9); expect(new Set(ids).size).toBe(9); for (const id of ids) expect(Object.values(FALLBACK_CITY_IDS).filter((city) => city.includes(id))).toHaveLength(1); });
  it("derives actual city membership from registered agent names", () => { expect(agentCity({ agent_id: "actual-new-id", name: "KKB Kannada outbound" })).toBe("hubli"); expect(agentCity({ agent_id: "another-new-id", name: "DKB Hindi" })).toBe("gzb"); });
  it("language takes precedence over fallback IDs", () => expect(agentCity({ agent_id: FALLBACK_CITY_IDS.gzb[0]!, name: "Kannada" })).toBe("hubli"));
  it("does not guess an unknown agent's city", () => expect(agentCity({ agent_id: "unknown", name: "Skilling Agent" })).toBeNull());
  it("a name with another language cannot inherit a fallback", () => expect(agentCity({ agent_id: FALLBACK_CITY_IDS.gzb[0]!, name: "English bot" })).toBeNull());
  it("a different explicit language cannot inherit a fallback", () => expect(agentCity({ agent_id: FALLBACK_CITY_IDS.gzb[0]!, language: "English" })).toBeNull());
});
