import { describe, expect, it } from "vitest";
import { ghaziabadZones, recordsFor, shortOf, topJobs, topJobsBlock, usableProfile, zoneTopJobs } from "./bluedots-records.model";
import { districtExtras, UNATTRIBUTED } from "./district-extras.model";

const prof = (created_by: string, lifecycle_status: string, o: Partial<{ role: string | null; geo: boolean; edu: string | null; exp: string | null }> = {}) => ({
  item_id: `p-${created_by}-${lifecycle_status}`, created_by, lifecycle_status, role_wanted_raw: o.role === undefined ? "Driver" : o.role, age_masked: null,
  education_category: o.edu ?? null, work_experience: o.exp ?? null, is_default_geo: o.geo === undefined ? false : o.geo,
});
const post = (created_by: string, positions: number, o: Partial<{ employer: string | null; role: string | null; status: string; at: string }> = {}) => ({
  item_id: `j-${created_by}-${positions}-${o.role ?? ""}`, created_by, positions, created_at: o.at ?? "2026-12-12T00:00:00Z", lifecycle_status: o.status ?? "live",
  employer: o.employer === undefined ? "Acme" : o.employer, role: o.role === undefined ? "Helper" : o.role, is_default_geo: false, lat: 28.75, lng: 77.29, salary_min: 10000, salary_max: null,
});

describe("usableProfile", () => {
  it("needs live, a real location and one of role, education or experience", () => {
    expect(usableProfile(prof("a", "live"))).toBe(true);
    expect(usableProfile(prof("a", "live", { role: null, edu: "12th" }))).toBe(true);
    expect(usableProfile(prof("a", "live", { geo: true }))).toBe(false);
    expect(usableProfile(prof("a", "live", { role: null }))).toBe(false);
    expect(usableProfile(prof("a", "draft"))).toBe(false);
  });
});

describe("records order", () => {
  it("lists the largest posts first behind a vacancy number, and the newest first behind the rest", () => {
    const providers = [{ id: "m", onboarded_by_org_id: "c1", onboarded_source_id: null, created_at: "2026-12-01T00:00:00Z" }] as unknown as Parameters<typeof recordsFor>[1]["providers"];
    const postings = [post("m", 2, { at: "2026-12-14T00:00:00Z" }), post("m", 9000, { at: "2026-12-02T00:00:00Z" }), post("m", 30, { at: "2026-12-10T00:00:00Z" })];
    const order = (m: Parameters<typeof recordsFor>[0]) => recordsFor(m, { users: [], profiles: [], applies: [], postings, providers }, {}, id => id).map(r => r.cells.Vacancies);
    expect(order("vacancies")).toEqual([9000, 30, 2]);
    expect(order("openPosts")).toEqual([9000, 30, 2]);
    expect(order("posts")).toEqual([2, 30, 9000]);
  });
});

describe("job post Missing", () => {
  it("treats NA and Any as no job role, like the Has job role column", () => {
    const providers = [{ id: "m", onboarded_by_org_id: "c1", onboarded_source_id: null, created_at: "2026-12-12T00:00:00Z" }] as unknown as Parameters<typeof recordsFor>[1]["providers"];
    const missing = (role: string) => recordsFor("openPosts", { users: [], profiles: [], applies: [], postings: [post("m", 2, { role })], providers }, {}, id => id)[0].cells.Missing;
    expect(missing("NA")).toBe("job role");
    expect(missing(" any ")).toBe("job role");
    expect(missing("Helper")).toBe("—");
  });
});

describe("topJobs", () => {
  it("shares a multi-role post's openings and counts each seeker once per role", () => {
    const rows = topJobs([{ created_by: "m1", role: "Driver / Helper", positions: 5 }, { created_by: "m2", role: "driver", positions: 2 }, { created_by: "m2", role: "Driver", positions: 0 }], [{ created_by: "s1", role_wanted_raw: "Driver, delivery" }, { created_by: "s1", role_wanted_raw: "Driver" }]);
    const driver = rows.find(r => r.role === "Driver")!;
    expect(driver.vacancies).toBe(5); // 3 of the shared 5 (first takes the remainder) + 2
    expect(driver.seekers).toBe(1);
    expect(driver.msmes).toBe(2); // each MSME once, however many posts
    expect(rows.find(r => r.role === "Helper")!.vacancies).toBe(2);
  });
});

describe("ghaziabadZones", () => {
  it("places live dots by their own point and skips default locations", () => {
    const z = ghaziabadZones([{ ...prof("a", "live"), lat: 28.83, lng: 77.57 }, { ...prof("b", "live", { geo: true }), lat: 28.83, lng: 77.57 }], [{ ...post("p", 4), lat: 28.83, lng: 77.57 }]);
    expect(z.find(r => r.zone === "Modinagar")).toEqual({ zone: "Modinagar", liveProfiles: 1, livePosts: 1, openings: 4 });
    expect(z.reduce((s, r) => s + r.liveProfiles, 0)).toBe(1);
  });
});

describe("recordsFor matches the counts", () => {
  const NOW = Date.parse("2026-12-16T00:00:00Z");
  const users = [
    { id: "u1", created_at: "2026-12-12T00:00:00Z", onboarded_by_org_id: "c1", onboarded_via: "link", onboarded_source_id: "q1" },
    { id: "u2", created_at: "2026-12-12T00:00:00Z", onboarded_by_org_id: "c1", onboarded_via: "voice" },
    { id: "u3", created_at: "2026-12-12T00:00:00Z", onboarded_by_org_id: null, onboarded_via: "self" },
    { id: "u4", created_at: "2026-11-01T00:00:00Z", onboarded_by_org_id: "c1", onboarded_via: "link" },
  ];
  const profiles = [prof("u1", "live"), prof("u2", "draft"), prof("u4", "live", { geo: true })];
  const providers = [{ id: "p1", onboarded_by_org_id: "c1", created_at: "2026-12-12T00:00:00Z" }, { id: "p2", onboarded_by_org_id: "c1", created_at: "2026-12-12T00:00:00Z" }];
  const postings = [post("p1", 3)];
  const scope = { from: "2026-12-10T00:00:00Z", to: null };
  const armOf = (o: string | null) => (o ?? UNATTRIBUTED) === "c1" || !o ? o ?? UNATTRIBUTED : null;
  const r = districtExtras(users, profiles, [], postings, providers, ["c1"], scope, NOW);
  const t = { ...r.arms.c1.seekers };
  const count = (m: Parameters<typeof recordsFor>[0]) => recordsFor(m, { users, profiles, applies: [], postings, providers }, scope, armOf).length;
  it("seekers, live, drafts and no-usable", () => {
    expect(count("seekers")).toBe(t.signedUp + r.arms[UNATTRIBUTED].seekers.signedUp);
    expect(count("live")).toBe(t.live);
    expect(count("drafts")).toBe(t.started - t.live);
    expect(count("noUsable")).toBe(t.signedUp + r.arms[UNATTRIBUTED].seekers.signedUp - t.usable);
  });
  it("MSMEs, live posts and open profiles", () => {
    expect(count("msmes")).toBe(r.arms.c1.employers.joined);
    expect(count("noLiveJob")).toBe(r.arms.c1.employers.joined - r.arms.c1.employers.withLiveJob);
    expect(count("posts")).toBe(r.arms.c1.posts.periodLive);
    expect(count("openProfiles")).toBe(r.arms.c1.open.livePeople + r.arms[UNATTRIBUTED].open.livePeople);
  });
  it("applied, MSMEs with a live job and job posts open today", () => {
    // An application with an unreadable date still counts as applied, on the card and in the records.
    const applies = [{ source_item_owner: "u1", created_at: "2026-12-13T00:00:00Z" }, { source_item_owner: "u2", created_at: "not a date" }];
    const ra = districtExtras(users, profiles, applies, postings, providers, ["c1"], scope, NOW);
    expect(recordsFor("applied", { users, profiles, applies, postings, providers }, scope, armOf).length).toBe(ra.arms.c1.seekers.applied + ra.arms[UNATTRIBUTED].seekers.applied);
    expect(ra.arms.c1.seekers.applied).toBe(2);
    expect(count("withLive")).toBe(r.arms.c1.employers.withLiveJob);
    expect(count("openPosts")).toBe(r.arms.c1.posts.live);
  });
  it("open profiles follow the Seeker source filter like the card", () => {
    const voice = { ...scope, source: "voice" };
    const rv = districtExtras(users, profiles, [], postings, providers, ["c1"], voice, NOW);
    const n = recordsFor("openProfiles", { users, profiles, applies: [], postings, providers }, voice, armOf).length;
    expect(n).toBe(rv.arms.c1.open.livePeople + rv.arms[UNATTRIBUTED].open.livePeople);
  });
  it("counts people live today, not profiles: one person with two live profiles is one", () => {
    const two = [...profiles, { ...prof("u1", "live"), item_id: "p-u1-second" }];
    const r2 = districtExtras(users, two, [], postings, providers, ["c1"], scope, NOW);
    // u1 (2 live, joined in period) and u4 (1 live, joined before the period): 2 people, whatever the period.
    expect(r2.arms.c1.open.livePeople).toBe(2);
    expect(recordsFor("openProfiles", { users, profiles: two, applies: [], postings, providers }, scope, armOf).length).toBe(2);
  });
  it("vacancies list the same posts as job posts, and their openings add up to the card", () => {
    const recs = recordsFor("vacancies", { users, profiles, applies: [], postings, providers }, scope, armOf);
    expect(recs.length).toBe(r.arms.c1.posts.periodLive);
    expect(recs.reduce((t, x) => t + Number(x.cells.Vacancies), 0)).toBe(r.arms.c1.posts.periodOpenings);
  });
  it("never carries a job seeker's name or full id", () => {
    const long = [{ ...users[0], id: "8f2c1d9e-4b7a-4c11-9d3e-0a1b2c3d4e5f" }];
    const rec = recordsFor("seekers", { users: long, profiles: [], applies: [], postings: [], providers: [] }, scope, armOf)[0];
    expect(rec.cells["Job seeker"]).toBe("…3d4e5f");
    expect(JSON.stringify(rec.cells)).not.toContain(long[0].id);
    expect(Object.keys(rec.cells)).not.toContain("Name");
  });
});

describe("zoneTopJobs", () => {
  it("counts each zone's live posts and profiles only, matching ghaziabadZones", () => {
    const profiles = [{ ...prof("a", "live", { role: "Driver" }), lat: 28.83, lng: 77.57 }, { ...prof("b", "live", { role: "Driver" }), lat: 28.75, lng: 77.29 }, { ...prof("c", "draft"), lat: 28.83, lng: 77.57 }];
    const posts = [{ ...post("p", 4, { role: "Driver" }), lat: 28.83, lng: 77.57 }, { ...post("q", 9, { role: "Driver", status: "draft" }), lat: 28.83, lng: 77.57 }];
    const t = zoneTopJobs(profiles, posts);
    expect(t.Modinagar).toEqual([{ role: expect.any(String), vacancies: 4, msmes: 1, seekers: 1, names: ["driver"] }]);
    expect(t["Loni & Tronica City"].map(r => [r.vacancies, r.seekers])).toEqual([[0, 1]]);
    expect(t.Vijaynagar).toEqual([]);
  });
});

describe("topJobsBlock", () => {
  const user = (id: string, via: string) => ({ id, created_at: "2026-12-12T00:00:00Z", onboarded_by_org_id: "c1", onboarded_via: via });
  const users = [user("u1", "voice"), user("u2", "link")];
  const profiles = [prof("u1", "live", { role: "Driver" }), prof("u2", "live", { role: "Cook" })];
  const posts = [post("m1", 3, { role: "Driver" })];
  const all = { from: null, to: null, source: null };
  it("counts every job seeker with no Joined through pick", () => {
    const b = topJobsBlock(users, profiles, posts, all, false);
    expect(b.topJobs.map(r => [r.role, r.seekers])).toEqual(expect.arrayContaining([["Cook", 1]]));
  });
  it("counts only job seekers who joined that way; jobs stay", () => {
    const b = topJobsBlock(users, profiles, posts, { ...all, source: "qr" }, false);
    expect(b.topJobs.filter(r => r.seekers).map(r => r.role)).toEqual(["Cook"]);
    expect(b.topJobs.find(r => r.vacancies)?.vacancies).toBe(3);
  });
  it("follows the period: an older post still open is left out", () => {
    const b = topJobsBlock(users, profiles, posts, { ...all, from: "2027-01-01T00:00:00Z" }, false);
    expect(b.topJobs).toEqual([]);
  });
  it("keeps a role with a big shortage even when 12 others beat it on vacancies and on job seekers", () => {
    const roles = ["Cook", "Driver", "Tailor", "Welder", "Plumber", "Electrician", "Carpenter", "Painter", "Beautician", "Security guard", "Packer", "Teacher"];
    const many = roles.flatMap((role, i) => Array.from({ length: 10 }, (_, k) => prof(`s${i}-${k}`, "live", { role })));
    const people = many.map(p => user(p.created_by, "voice"));
    const b = topJobsBlock(people, many, [...roles.map((role, i) => post(`m${i}`, 10, { role })), post("mx", 9, { role: "Nurse" })], all, false);
    expect(b.topJobs.map(shortOf).filter(Boolean)).toEqual([9]);
  });
});
