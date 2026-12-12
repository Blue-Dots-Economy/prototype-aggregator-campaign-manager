import { describe, expect, it } from "vitest";
import { aggregateV2Seekers, type V2Profile, type V2User } from "./bluedots-v2.model";

describe("pilot coordinator attribution", () => {
  it("counts seekers without a coordinator in the unattributed bucket", () => {
    const user: V2User = {
      id: "seeker-without-coordinator",
      created_at: "2026-12-01T00:00:00.000Z",
      domains: ["seeker"],
      onboarded_by_org_id: null,
      onboarded_via: "self",
    };
    const profile: V2Profile = {
      item_id: "profile-without-coordinator",
      created_by: user.id,
      created_at: user.created_at,
      lifecycle_status: "live",
      role_wanted_raw: "Driver",
      age_masked: "25–34",
      education_category: "Secondary",
      work_experience: "None",
      is_default_geo: false,
    };

    const result = aggregateV2Seekers([user], [profile], [], ["unattributed"], {}, Date.parse("2026-12-02T00:00:00.000Z"));

    expect(result.byCoord["unattributed"]?.live.stats.dots).toBe(1);
    expect(result.totals.live.stats.dots).toBe(1);
  });
});
