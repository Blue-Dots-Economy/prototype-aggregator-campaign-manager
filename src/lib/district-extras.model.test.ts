import { describe, expect, it } from "vitest";
import { districtExtras, qrArmsByCoord, qrTotals, isGzbPlace, qrStats, sumArms, UNATTRIBUTED, upDistrictOf, UP_DISTRICT_NAMES, coverageOf, isJfcAreaPlace, withoutTestAccounts, programmeDistrict, PROGRAMME_DISTRICTS } from "./district-extras.model";

const NOW = Date.parse("2026-12-16T00:00:00Z");
const u = (id: string, arm = "c1", created_at = "2026-12-01T00:00:00Z", via: string | null = "link") => ({ id, created_at, onboarded_by_org_id: arm, onboarded_via: via });
const prof = (created_by: string, lifecycle_status: string, full = true) => ({
  created_by, lifecycle_status, role_wanted_raw: full ? "Driver" : null, age_masked: full ? "25-30" : null,
  education_category: full ? "12th" : null, work_experience: full ? "2 years" : null, is_default_geo: full ? false : true,
});
const apply = (owner: string, created_at: string) => ({ source_item_owner: owner, created_at });

describe("districtExtras seekers", () => {
  it("builds the cohort funnel, activity and field completion per arm", () => {
    const users = [u("new", "c1", "2026-12-14T00:00:00Z"), u("act"), u("risk"), u("idle"), u("draft"), u("none"), u("x", "other")];
    const profiles = [prof("new", "live"), prof("act", "live"), prof("risk", "live", false), prof("idle", "live"), prof("idle", "retired"), prof("draft", "draft"), prof("x", "live")];
    const applies = [apply("act", "2026-12-10T00:00:00Z"), apply("risk", "2026-10-20T00:00:00Z"), apply("draft", "2026-12-10T00:00:00Z")];
    const s = districtExtras(users, profiles, applies, [], [], ["c1"], {}, NOW).arms.c1.seekers;
    expect(s).toEqual({
      signedUp: 6, started: 5, live: 4, applied: 3, usable: 3,
      new7d: 1, active: 1, atRisk: 1, inactive: 1,
      fields: { total: 4, role: 3, location: 3, experience: 3, age: 3, education: 3 },
    });
    // Activity always adds up to the live seekers.
    expect(s.new7d + s.active + s.atRisk + s.inactive).toBe(s.live);
  });

  it("applies the date window and source filter to the cohort", () => {
    const users = [u("a", "c1", "2026-12-01T00:00:00Z"), u("b", "c1", "2026-12-12T00:00:00Z", "jobstack_migration"), u("c", "c1", "2026-12-12T00:00:00Z")];
    const r = districtExtras(users, [], [], [], [], ["c1"], { from: "2026-12-10T00:00:00Z", to: null, source: "bulk" }, NOW);
    expect(r.arms.c1.seekers.signedUp).toBe(1);
    expect(r.arms.c1.seekers.started).toBe(0);
  });
});

describe("districtExtras employers and posts", () => {
  it("counts open posts per arm whatever the period", () => {
    const providers = [{ id: "p1", onboarded_by_org_id: "c1" }];
    const postings = [{ created_by: "p1", created_at: "2026-11-01T00:00:00Z", lifecycle_status: "live", positions: 4 }, { created_by: "p1", created_at: null, lifecycle_status: "draft", positions: 9 }];
    const r = districtExtras([], [], [], postings, providers, ["c1"], { from: "2026-12-10T00:00:00Z", to: null }, NOW);
    expect(r.listings).toBe(0);
    expect(r.arms.c1.posts).toEqual({ live: 1, draft: 1, openings: 4, periodLive: 0, periodOpenings: 0, msmes: 1, periodMsmes: 0, periodLocated: 0, periodRole: 0, periodPositions: 0, periodPay: 0, periodMin: 0, total: 2, located: 0 });
  });

  it("builds the employer funnel from employers who joined in the period", () => {
    const providers = [{ id: "new", onboarded_by_org_id: "c1", created_at: "2026-12-12T00:00:00Z" }, { id: "old", onboarded_by_org_id: "c1", created_at: "2026-11-01T00:00:00Z" }, { id: "idle", onboarded_by_org_id: "c1", created_at: "2026-12-13T00:00:00Z" }];
    const postings = [
      { created_by: "new", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 3 },
      { created_by: "new", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 2 },
      { created_by: "old", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 9 },
    ];
    const r = districtExtras([], [], [], postings, providers, ["c1"], { from: "2026-12-10T00:00:00Z", to: null }, NOW);
    expect(r.arms.c1.employers).toEqual({ joined: 2, new7d: 2, withLiveJob: 1, livePosts: 2, openings: 5 });
    expect(r.arms.c1.posts).toEqual({ live: 3, draft: 0, openings: 14, periodLive: 3, periodOpenings: 14, msmes: 2, periodMsmes: 2, periodLocated: 0, periodRole: 0, periodPositions: 3, periodPay: 0, periodMin: 0, total: 3, located: 0 });
    expect([r.listings, r.vacancies]).toEqual([3, 14]);
  });

  it("sums arms the same way at every level", () => {
    const providers = [{ id: "p1", onboarded_by_org_id: "c1" }, { id: "p2", onboarded_by_org_id: "c2" }];
    const postings = [{ created_by: "p1", created_at: null, lifecycle_status: "live", positions: 2 }, { created_by: "p2", created_at: null, lifecycle_status: "live", positions: 5 }];
    const r = districtExtras([u("a", "c1"), u("b", "c2")], [prof("a", "live")], [], postings, providers, ["c1", "c2"], {}, NOW);
    const t = sumArms([r.arms.c1, r.arms.c2, undefined]);
    expect(t.posts).toEqual({ live: 2, draft: 0, openings: 7, periodLive: 2, periodOpenings: 7, msmes: 2, periodMsmes: 2, periodLocated: 0, periodRole: 0, periodPositions: 2, periodPay: 0, periodMin: 0, total: 2, located: 0 });
    expect(t.seekers.signedUp).toBe(2);
    expect(t.seekers.fields.total).toBe(1);
  });
});

describe("districtExtras unattributed arm", () => {
  it("counts seekers and MSMEs with no coordinator instead of dropping them", () => {
    const users = [u("a"), { ...u("b"), onboarded_by_org_id: null }];
    const providers = [{ id: "p1", onboarded_by_org_id: null }];
    const postings = [{ created_by: "p1", created_at: null, lifecycle_status: "live", positions: 3 }];
    const r = districtExtras(users, [], [], postings, providers, ["c1"], {}, NOW);
    expect(r.arms[UNATTRIBUTED].seekers.signedUp).toBe(1);
    expect(r.arms[UNATTRIBUTED].posts.openings).toBe(3);
    expect(sumArms(Object.values(r.arms)).seekers.signedUp).toBe(2);
    expect(r.vacancies).toBe(3);
  });
});

describe("districtExtras QR filter", () => {
  it("keeps only the seekers and employers who came through the chosen QR", () => {
    const users = [{ ...u("a"), onboarded_source_id: "qr1" }, { ...u("b"), onboarded_source_id: "qr2" }];
    const providers = [{ id: "p1", onboarded_by_org_id: "c1", onboarded_source_id: "qr1" }, { id: "p2", onboarded_by_org_id: "c1", onboarded_source_id: null }];
    const postings = [{ created_by: "p1", created_at: null, lifecycle_status: "live", positions: 2 }, { created_by: "p2", created_at: null, lifecycle_status: "live", positions: 5 }];
    const r = districtExtras(users, [], [], postings, providers, ["c1"], { qr: "qr1" }, NOW);
    expect(r.arms.c1.seekers.signedUp).toBe(1);
    expect(r.arms.c1.employers.joined).toBe(1);
    expect(r.arms.c1.posts.live).toBe(1);
    expect(r.arms.c1.posts.openings).toBe(2);
  });
});

describe("districtExtras unique MSMEs", () => {
  it("counts each MSME with a live posting once", () => {
    const providers = [{ id: "p1", onboarded_by_org_id: "c1" }, { id: "p2", onboarded_by_org_id: "c1" }];
    const postings = [
      { created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 1 },
      { created_by: "p1", created_at: "2026-11-01T00:00:00Z", lifecycle_status: "live", positions: 1 },
      { created_by: "p2", created_at: "2026-11-01T00:00:00Z", lifecycle_status: "draft", positions: 1 },
    ];
    const r = districtExtras([], [], [], postings, providers, ["c1"], { from: "2026-12-10T00:00:00Z" }, NOW);
    expect([r.arms.c1.posts.msmes, r.arms.c1.posts.periodMsmes, r.arms.c1.posts.live]).toEqual([1, 1, 2]);
  });
});

describe("qrStats", () => {
  it("gives each QR link its All time table row, and counts sign-ups by whole IST days", () => {
    const users = [{ ...u("a"), created_at: "2026-10-01T00:00:00Z", onboarded_source_id: "q1" }, { ...u("b"), created_at: "bad", onboarded_source_id: "q1" }, { ...u("c"), onboarded_source_id: "deleted" }];
    // 9 Dec 00:00 IST is the first moment of the last 7 days on 15 Dec.
    const providers = [{ id: "p1", onboarded_by_org_id: "c1", created_at: "2026-12-08T18:30:00Z", onboarded_source_id: "q1" }, { id: "p2", onboarded_by_org_id: "c1", created_at: "2026-12-08T18:29:00Z", onboarded_source_id: "q1" }];
    const postings = [{ created_by: "p1", created_at: null, lifecycle_status: "live", positions: 3, is_default_geo: false, lat: 28.75, lng: 77.29, salary_min: 10000 }, { created_by: "p1", created_at: null, lifecycle_status: "draft", positions: 0 }];
    const now = Date.parse("2026-12-15T06:00:00Z");
    const r = qrStats(users, [prof("a", "live")], [], postings, providers, ["c1"], ["q1", "q2"], now);
    expect(Object.keys(r)).toEqual(["q1"]);
    expect(r.q1).toMatchObject({ last7: 1, last30: 2, first: "2026-10-01T00:00:00Z", last: "2026-12-08T18:30:00Z" });
    expect(r.q1.all).toEqual(qrTotals(qrArmsByCoord(users, [prof("a", "live")], [], postings, providers, ["c1"], ["q1", "q2"], {}, now), null).q1);
    expect(r.q1.all.posts).toMatchObject({ total: 2, periodLive: 1, periodPay: 1, periodLocated: 1, periodPositions: 1 });
  });
});

describe("isGzbPlace", () => {
  it("matches Ghaziabad and its localities, in English and Hindi", () => {
    for (const t of ["Ghaziabad", "GZB camp", "Indirapuram mela", "Loni block", "गाज़ियाबाद", "Raj Nagar Extension"]) expect(isGzbPlace(t)).toBe(true);
  });
  it("does not match other UP places or empty values", () => {
    for (const t of ["Lucknow", "Noida Sector 62", "Kanpur", "Glonibad", "", null, undefined]) expect(isGzbPlace(t)).toBe(false);
  });
});

describe("qrArmsByCoord", () => {
  it("keys seekers and MSMEs by their QR link, with everyone else under how they joined", () => {
    const users = [{ ...u("a"), onboarded_source_id: "q1" }, { ...u("b", "c2"), onboarded_source_id: "q1" }, { ...u("c"), onboarded_source_id: null }];
    const providers = [{ id: "p1", onboarded_by_org_id: "c1", created_at: "2026-12-12T00:00:00Z", onboarded_source_id: "q2" }];
    const postings = [{ created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 5 }];
    const byCoord = qrArmsByCoord(users, [], [], postings, providers, ["c1", "c2"], ["q1", "q2"], {}, NOW), all = qrTotals(byCoord, null);
    expect(all.q1.seekers.signedUp).toBe(2);
    expect(all["no-qr:link"].seekers.signedUp).toBe(1);
    expect(all.q2.employers).toMatchObject({ joined: 1, withLiveJob: 1, livePosts: 1, openings: 5 });
    expect(all["no-qr:link"].employers.joined).toBe(0);
    // Inside one coordinator, its own people only: c2's person on c1's QR stays with c2.
    expect(qrTotals(byCoord, ["c1"]).q1.seekers.signedUp).toBe(1);
    expect(qrTotals(byCoord, ["c2"]).q1.seekers.signedUp).toBe(1);
  });

  it("puts seekers and MSMEs whose QR is not a district link under how they joined", () => {
    const users = [{ ...u("a"), onboarded_source_id: "gone" }];
    const providers = [{ id: "p1", onboarded_by_org_id: "c1", created_at: "2026-12-12T00:00:00Z", onboarded_source_id: "gone" }];
    const postings = [{ created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 3 }, { created_by: "stranger", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 9 }];
    const all = qrTotals(qrArmsByCoord(users, [], [], postings, providers, ["c1"], ["q1"], {}, NOW), null);
    expect(all["no-qr:link"].seekers.signedUp).toBe(1);
    expect(all["no-qr:"].employers).toMatchObject({ joined: 1, livePosts: 1, openings: 3 });
    expect(all.q1).toBeUndefined();
  });
});

describe("posts.periodLocated", () => {
  it("counts live posts of the period with a full location: own point, not a city's centre", () => {
    const providers = [{ id: "p1", onboarded_by_org_id: "c1" }];
    const postings = [
      { created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 1, is_default_geo: false, lat: 26.87, lng: 80.99 },
      { created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 1, is_default_geo: true, lat: 26.87, lng: 80.99 },
      // Just "Lucknow": the city's centre point.
      { created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 1, is_default_geo: false, lat: 26.84669, lng: 80.94617 },
      { created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 1, is_default_geo: false },
      { created_by: "p1", created_at: "2026-11-01T00:00:00Z", lifecycle_status: "live", positions: 1, is_default_geo: false, lat: 26.87, lng: 80.99 },
    ];
    const r = districtExtras([], [], [], postings, providers, ["c1"], { from: "2026-12-10T00:00:00Z", to: null }, NOW);
    expect(r.arms.c1.posts.periodLocated).toBe(1);
    expect(r.arms.c1.posts.periodLive).toBe(4);
  });
});

describe("upDistrictOf knows every UP district", () => {
  it("names districts beyond the first seven, old names included", () => {
    expect(upDistrictOf("Prayagraj")).toBe("Prayagraj");
    expect(upDistrictOf("ALLAHABAD city")).toBe("Prayagraj");
    expect(upDistrictOf("Meerut cantt")).toBe("Meerut");
    expect(upDistrictOf("Faizabad")).toBe("Ayodhya");
    expect(upDistrictOf("Kanpur Dehat")).toBe("Kanpur");
    expect(upDistrictOf("Ghazipur")).toBe("Ghazipur");
    // 75 districts; Kanpur Nagar and Kanpur Dehat show as one Kanpur, and Kaushambi text means the Ghaziabad locality.
    expect(UP_DISTRICT_NAMES.length).toBe(73);
  });
  it("keeps Ghaziabad localities in Ghaziabad and needs whole words for short names", () => {
    expect(upDistrictOf("Kaushambi, Ghaziabad")).toBe("Ghaziabad");
    expect(upDistrictOf("Kaushambi")).toBe("Ghaziabad");
    expect(upDistrictOf("Mau")).toBe("Mau");
    expect(upDistrictOf("Maurya Enterprises")).toBeNull();
    expect(upDistrictOf("Etah")).toBe("Etah");
    expect(upDistrictOf("Delhi")).toBeNull();
  });
  it("lets a named district win over a Ghaziabad locality, but not a road's name", () => {
    expect(upDistrictOf("Shastri Nagar, Meerut")).toBe("Meerut");
    expect(upDistrictOf("Vijay Nagar, Kanpur")).toBe("Kanpur");
    expect(upDistrictOf("Meerut Road, Raj Nagar")).toBe("Ghaziabad");
    expect(upDistrictOf("Meerut Road")).toBe("Meerut");
    expect(upDistrictOf("Shastri Nagar")).toBe("Ghaziabad");
    expect(isJfcAreaPlace("Shastri Nagar, Meerut")).toBe(false);
    expect(isJfcAreaPlace("Delhi Meerut Road, Raj Nagar Extension")).toBe(true);
  });
});


describe("coverageOf", () => {
  it("reports unlisted coordinators, orphan rows and undated sign-ups", () => {
    const users = [
      { id: "u1", created_at: "2026-12-01T00:00:00Z", onboarded_by_org_id: "c1", onboarded_via: "link" },
      { id: "u2", created_at: "2026-12-01T00:00:00Z", onboarded_by_org_id: "ghost", onboarded_via: "link" },
      { id: "u3", created_at: "", onboarded_by_org_id: null, onboarded_via: null },
    ];
    const providers = [{ id: "p1", onboarded_by_org_id: "ghost", created_at: "2026-12-01T00:00:00Z" }];
    const c = coverageOf(users, providers, [{ created_by: "p1" }, { created_by: "x" }, { created_by: "x" }], [{ created_by: "u1" }, { created_by: "y" }, { created_by: "y" }], new Set(["c1"]));
    expect(c).toEqual({ unlistedSeekers: 1, unlistedMsmes: 1, orphanPosts: 2, orphanProfiles: 1, undated: 1 });
  });
  it("is all zero when everything is placed", () => {
    expect(coverageOf([{ id: "u1", created_at: "2026-12-01T00:00:00Z", onboarded_by_org_id: null, onboarded_via: null }], [], [], [{ created_by: "u1" }], new Set())).toEqual({ unlistedSeekers: 0, unlistedMsmes: 0, orphanPosts: 0, orphanProfiles: 0, undated: 0 });
  });
});

describe("programmeDistrict", () => {
  it("keeps the seven page districts, folds Hapur and Baghpat into Ghaziabad, and leaves the rest out", () => {
    expect(PROGRAMME_DISTRICTS).toEqual(["Ghaziabad", "Noida", "Lucknow", "Kanpur", "Varanasi", "Gorakhpur", "Jhansi"]);
    expect(programmeDistrict("Lucknow")).toBe("Lucknow");
    expect(programmeDistrict("Hapur")).toBe("Ghaziabad");
    expect(programmeDistrict(upDistrictOf("Baghpat"))).toBe("Ghaziabad");
    expect(programmeDistrict(upDistrictOf("Meerut"))).toBeNull();
    expect(programmeDistrict(null)).toBeNull();
  });
});

describe("withoutTestAccounts", () => {
  const rows = {
    users: [{ id: "u1", onboarded_by_org_id: "c1" }, { id: "u2", onboarded_by_org_id: "test" }, { id: "u3", onboarded_by_org_id: "ghost" }, { id: "u4", onboarded_by_org_id: null }],
    providers: [{ id: "p1", onboarded_by_org_id: "c1" }, { id: "p2", onboarded_by_org_id: "test" }],
    profiles: [{ created_by: "u1" }, { created_by: "u2" }], applies: [{ source_item_owner: "u2" }, { source_item_owner: "u3" }], postings: [{ created_by: "p1" }, { created_by: "p2" }],
  };
  it("drops only people of coordinators the rollup leaves out, with everything they made", () => {
    const r = withoutTestAccounts(rows, ["c1", "test"], ["c1"]);
    expect(r.users.map(u => u.id)).toEqual(["u1", "u3", "u4"]);
    expect(r.providers.map(p => p.id)).toEqual(["p1"]);
    expect([r.profiles.length, r.applies.length, r.postings.length]).toEqual([1, 1, 1]);
  });
  it("drops nothing when the coordinator list or the rollup is empty", () => {
    expect(withoutTestAccounts(rows, [], ["c1"])).toBe(rows);
    expect(withoutTestAccounts(rows, ["c1", "test"], [])).toBe(rows);
  });
});
