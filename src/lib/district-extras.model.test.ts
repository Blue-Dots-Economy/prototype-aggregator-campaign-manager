import { describe, expect, it } from "vitest";
import { districtExtras, extrasTrend, isGzbPlace, NO_QR, qrFieldStats, sumArms, UNATTRIBUTED, upDistrictOf, UP_DISTRICT_NAMES, coverageOf, programmeDistrict, PROGRAMME_DISTRICTS } from "./district-extras.model";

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
  it("is not added when arms are keyed by QR", () => {
    const r = districtExtras([], [], [], [], [], ["qr1", NO_QR], {}, NOW, "qr");
    expect(Object.keys(r.arms)).toEqual(["qr1", NO_QR]);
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

describe("qrFieldStats", () => {
  it("splits field completion by the QR each seeker or MSME came through", () => {
    const users = [{ ...u("a"), onboarded_source_id: "q1" }];
    const providers = [{ id: "p1", onboarded_by_org_id: "c1", onboarded_source_id: "q2" }];
    const postings = [{ created_by: "p1", created_at: null, lifecycle_status: "live", positions: 3, is_default_geo: false, salary_min: 10000 }, { created_by: "p1", created_at: null, lifecycle_status: "draft", positions: 0 }];
    const r = qrFieldStats(users, [prof("a", "live")], postings, providers);
    expect(r.q1.seekers.total).toBe(1);
    expect(r.q2.postings).toEqual({ total: 2, live: 1, salary: 1, location: 1, positions: 1 });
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

describe("districtExtras by QR", () => {
  it("keys seekers and MSMEs by their QR link, with everyone else under NO_QR", () => {
    const users = [{ ...u("a"), onboarded_source_id: "q1" }, { ...u("b", "c2"), onboarded_source_id: "q1" }, { ...u("c"), onboarded_source_id: null }];
    const providers = [{ id: "p1", onboarded_by_org_id: "c1", created_at: "2026-12-12T00:00:00Z", onboarded_source_id: "q2" }];
    const postings = [{ created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 5 }];
    const r = districtExtras(users, [], [], postings, providers, ["q1", "q2", NO_QR], {}, NOW, "qr");
    expect(r.arms.q1.seekers.signedUp).toBe(2);
    expect(r.arms[NO_QR].seekers.signedUp).toBe(1);
    expect(r.arms.q2.employers).toMatchObject({ joined: 1, withLiveJob: 1, livePosts: 1, openings: 5 });
    expect(r.arms[NO_QR].employers.joined).toBe(0);
  });

  it("puts seekers and MSMEs whose QR is not a district link under NO_QR", () => {
    const users = [{ ...u("a"), onboarded_source_id: "gone" }];
    const providers = [{ id: "p1", onboarded_by_org_id: "c1", created_at: "2026-12-12T00:00:00Z", onboarded_source_id: "gone" }];
    const postings = [{ created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 3 }, { created_by: "stranger", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 9 }];
    const r = districtExtras(users, [], [], postings, providers, ["q1", NO_QR], {}, NOW, "qr");
    expect(r.arms[NO_QR].seekers.signedUp).toBe(1);
    expect(r.arms[NO_QR].employers).toMatchObject({ joined: 1, livePosts: 1, openings: 3 });
    expect(r.listings).toBe(1);
    expect(r.arms.q1.seekers.signedUp).toBe(0);
  });
});

describe("extrasTrend", () => {
  const arms = new Set(["c1"]);
  it("buckets a short period by IST day, zero-filled, live/draft/other adding up to sign-ups", () => {
    // 2026-12-10 18:29Z is 23:59 IST on the 10th; 18:31Z is the 11th in IST.
    const users = [u("a", "c1", "2026-12-10T18:29:00Z"), u("b", "c1", "2026-12-10T18:31:00Z"), u("c", "c1", "2026-12-12T05:00:00Z"), u("x", "other", "2026-12-12T05:00:00Z")];
    const profiles = [prof("a", "live"), prof("b", "draft"), prof("b", "live")];
    const providers = [{ id: "p1", onboarded_by_org_id: "c1", created_at: "2026-12-11T06:00:00Z" }];
    const t = extrasTrend(users, profiles, providers, arms, { from: "2026-12-09T18:30:00Z", to: "2026-12-12T18:30:00Z" }, NOW);
    expect(t.unit).toBe("day");
    expect(t.points).toEqual([
      { key: "2026-12-10", live: 1, draft: 0, other: 0, msmes: 0 },
      { key: "2026-12-11", live: 1, draft: 0, other: 0, msmes: 1 },
      { key: "2026-12-12", live: 0, draft: 0, other: 1, msmes: 0 },
    ]);
  });
  it("uses Monday weeks up to a year and months beyond", () => {
    const users = [u("a", "c1", "2026-11-04T06:00:00Z")];
    const week = extrasTrend(users, [], [], arms, { from: "2026-10-01T00:00:00Z", to: "2026-12-01T00:00:00Z" }, NOW);
    expect(week.unit).toBe("week");
    expect(week.points.find(p => p.other)?.key).toBe("2026-11-02");
    const all = extrasTrend([u("a", "c1", "2024-01-15T06:00:00Z"), u("b", "c1", "2026-12-01T06:00:00Z")], [], [], arms, {}, NOW);
    expect(all.unit).toBe("month");
    expect(all.points[0].key).toBe("2024-01-01");
    expect(all.points.reduce((s, p) => s + p.other, 0)).toBe(2);
  });
  it("matches the cohort of districtExtras", () => {
    const users = [u("a"), u("b", null as unknown as string), u("c", "gone")];
    const t = extrasTrend(users, [], [], arms, {}, NOW);
    const total = t.points.reduce((s, p) => s + p.live + p.draft + p.other, 0);
    const r = districtExtras(users, [], [], [], [], ["c1"], {}, NOW);
    expect(total).toBe(r.arms.c1.seekers.signedUp + r.arms[UNATTRIBUTED].seekers.signedUp);
  });
});

describe("posts.periodLocated", () => {
  it("counts live posts of the period with a real location", () => {
    const providers = [{ id: "p1", onboarded_by_org_id: "c1" }];
    const postings = [
      { created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 1, is_default_geo: false },
      { created_by: "p1", created_at: "2026-12-12T00:00:00Z", lifecycle_status: "live", positions: 1, is_default_geo: true },
      { created_by: "p1", created_at: "2026-11-01T00:00:00Z", lifecycle_status: "live", positions: 1, is_default_geo: false },
    ];
    const r = districtExtras([], [], [], postings, providers, ["c1"], { from: "2026-12-10T00:00:00Z", to: null }, NOW);
    expect(r.arms.c1.posts.periodLocated).toBe(1);
    expect(r.arms.c1.posts.periodLive).toBe(2);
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
