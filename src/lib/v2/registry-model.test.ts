import { describe, expect, it } from "vitest";
import { completenessPct, completenessSets, liveAndDraft } from "./registry-model";

const full = { lifecycle_status: "live", role_wanted_raw: "Welder", age_masked: "25", education_category: "ITI", work_experience: "2y", is_default_geo: false };
const empty = { lifecycle_status: "live", role_wanted_raw: "", age_masked: "", education_category: "", work_experience: "", is_default_geo: true };

describe("completenessPct", () => {
  it("averages the five fields over profiles", () => {
    expect(completenessPct({ total: 2, role: 2, location: 1, experience: 1, age: 0, education: 1 })).toBe(50);
  });
  it("is null with no profiles", () => {
    expect(completenessPct({ total: 0, role: 0, location: 0, experience: 0, age: 0, education: 0 })).toBeNull();
  });
});

describe("liveAndDraft", () => {
  it("keeps draft-only seekers apart from live", () => {
    const modes = { live: { stats: { dots: 7 } }, combined: { stats: { dots: 10 } } };
    expect(liveAndDraft(modes)).toEqual({ live: 7, draft: 3 });
  });
});

describe("completenessSets", () => {
  it("chunks each coordinator's live seekers by join order into sets of 50, drafts left out", () => {
    const users = Array.from({ length: 53 }, (_, i) => ({ id: `u${i}`, created_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(), onboarded_by_org_id: "c1" }));
    users.push({ id: "d1", created_at: "2026-01-01T00:00:00Z", onboarded_by_org_id: "c1" });
    const profiles = [
      ...users.slice(0, 50).map((u) => ({ ...full, created_by: u.id })),
      ...users.slice(50, 53).map((u) => ({ ...empty, created_by: u.id })),
      { ...full, created_by: "d1", lifecycle_status: "draft" },
    ];
    const sets = completenessSets(users, profiles);
    expect(sets.c1).toEqual([{ n: 50, pct: 100 }, { n: 3, pct: 0 }]);
  });
  it("uses the most complete live profile for a seeker with several", () => {
    const users = [{ id: "u1", created_at: "2026-01-01T00:00:00Z", onboarded_by_org_id: null }];
    const profiles = [{ ...empty, created_by: "u1" }, { ...full, created_by: "u1", role_wanted_raw: "" }];
    expect(completenessSets(users, profiles).unattributed).toEqual([{ n: 1, pct: 80 }]);
  });
});
