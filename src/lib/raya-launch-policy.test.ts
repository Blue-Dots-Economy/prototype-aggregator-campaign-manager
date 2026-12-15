import { describe, expect, it } from "vitest";
import { HUBLI_LAUNCH_MESSAGE, hasHubliLaunchMarker, rayaLaunchRefusal } from "./raya-launch-policy";

describe("Hubli new-launch policy", () => {
  it.each([
    { region: "KA" },
    { cityCampaign: "Hubli-Dharwad" },
    { region: "Karnataka" },
    { agentId: "live-ka", agentName: "KKB Slim Kannada" },
    { agentId: "new-id", agentName: "Hubli outbound" },
    { batchName: "KKB_KA_Day1" },
    { contacts: [{ _region: "KA" }] },
    { contacts: [{ district: "Dharwad" }] },
  ])("refuses a Hubli launch before Raya", (input) => {
    expect(rayaLaunchRefusal(input)).toBe(HUBLI_LAUNCH_MESSAGE);
  });

  it("allows a Ghaziabad launch", () => {
    expect(rayaLaunchRefusal({
      agentId: "live-hi", agentName: "KKB Slim Hindi", batchName: "KKB_GZB_Day1",
      region: "GZB", cityCampaign: "Ghaziabad", contacts: [{ _region: "GZB" }],
    })).toBeNull();
  });

  it("does not match ka inside unrelated words", () => {
    expect(hasHubliLaunchMarker("package")).toBe(false);
    expect(hasHubliLaunchMarker("KA")).toBe(true);
  });
});
