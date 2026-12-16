import { describe, expect, it } from "vitest";
import { districtExtras } from "./district-extras.model";

const u = (id: string, arm = "c1", created_at = "2026-12-10T00:00:00Z", via: string | null = "link") => ({ id, created_at, onboarded_by_org_id: arm, onboarded_via: via });

describe("districtExtras", () => {
  it("counts accounts, people, profiles, missing locations and vacancies", () => {
    const users = [u("a"), u("b"), u("c"), u("x", "other")];
    const profiles = [
      { created_by: "a", lifecycle_status: "live", is_default_geo: false },
      { created_by: "a", lifecycle_status: "draft", is_default_geo: true },
      { created_by: "b", lifecycle_status: "draft", is_default_geo: null },
      { created_by: "c", lifecycle_status: "retired", is_default_geo: false },
      { created_by: "x", lifecycle_status: "live", is_default_geo: false },
    ];
    const providers = [{ id: "p1", onboarded_by_org_id: "c1" }, { id: "p2", onboarded_by_org_id: "other" }];
    const postings = [
      { created_by: "p1", created_at: "2026-12-11T00:00:00Z", lifecycle_status: "live", positions: 5 },
      { created_by: "p1", created_at: "2026-12-11T00:00:00Z", lifecycle_status: "draft", positions: 9 },
      { created_by: "p1", created_at: "2026-12-11T00:00:00Z", lifecycle_status: "live", positions: null },
      { created_by: "p2", created_at: "2026-12-11T00:00:00Z", lifecycle_status: "live", positions: 7 },
    ];
    expect(districtExtras(users, profiles, postings, providers, ["c1"], {})).toEqual({
      accounts: 3, people: 2, noLiveProfile: 2, profiles: 3, missingLocation: 2, listings: 2, vacancies: 5,
      byCoord: { c1: { live: 2, draft: 1, openings: 5 } },
      employers: { total: 1, withLiveJob: 1, livePosts: 2, openings: 5 },
    });
  });

  it("applies the date window and source filter", () => {
    const users = [u("a", "c1", "2026-12-01T00:00:00Z"), u("b", "c1", "2026-12-12T00:00:00Z", "jobstack_migration"), u("c", "c1", "2026-12-12T00:00:00Z")];
    const r = districtExtras(users, [], [], [], ["c1"], { from: "2026-12-10T00:00:00Z", to: null, source: "bulk" });
    expect(r.accounts).toBe(1);
    expect(r.noLiveProfile).toBe(1);
  });

  it("counts open postings per coordinator outside the date window", () => {
    const providers = [{ id: "p1", onboarded_by_org_id: "c1" }];
    const postings = [{ created_by: "p1", created_at: "2026-11-01T00:00:00Z", lifecycle_status: "live", positions: 4 }];
    const r = districtExtras([], [], postings, providers, ["c1"], { from: "2026-12-10T00:00:00Z", to: null });
    expect(r.listings).toBe(0);
    expect(r.byCoord.c1).toEqual({ live: 1, draft: 0, openings: 4 });
  });

  it("builds the employer funnel from employers who joined in the period", () => {
    const providers = [{ id: "new", onboarded_by_org_id: "c1", created_at: "2026-12-12T00:00:00Z" }, { id: "old", onboarded_by_org_id: "c1", created_at: "2026-11-01T00:00:00Z" }, { id: "idle", onboarded_by_org_id: "c1", created_at: "2026-12-13T00:00:00Z" }];
    const postings = [
      { created_by: "new", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 3 },
      { created_by: "new", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 2 },
      { created_by: "old", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 9 },
    ];
    const r = districtExtras([], [], postings, providers, ["c1"], { from: "2026-12-10T00:00:00Z", to: null });
    expect(r.employers).toEqual({ total: 2, withLiveJob: 1, livePosts: 2, openings: 5 });
  });
});