// People & Jobs: every number equals its records list, and rows add up to the Total, on random data.
import { describe, expect, it } from "vitest";
import { byWay, districtExtras, qrArmsByCoord, qrTotals, sumArms, sourceOf, routeOf, noQrRow, UNATTRIBUTED, type ArmCounts, type ExtrasPosting, type ExtrasProfile, type ExtrasProvider, type ExtrasUser } from "@/lib/district-extras.model";
import { recordsFor, SUMS_OPENINGS, type Metric } from "@/lib/bluedots-records.model";

let seed = 7;
const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
const pick = <T,>(a: T[]) => a[rnd(a.length)];
const day = () => pick([null, ...Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i, rnd(24))).toISOString())]);
const coords = ["c1", "c2", "c3"], links = ["q1", "q2", "q3"];
const status = () => pick(["live", "live", "draft", "closed"]);
const users = Array.from({ length: 400 }, (_, i) => ({ id: `u${i}`, created_at: day() as string, onboarded_by_org_id: pick([null, ...coords]), onboarded_via: pick(["link", "voice", "bulk", "jobstack_migration", "self"]), onboarded_source_id: pick([null, ...links, "deleted"]) })) satisfies ExtrasUser[];
const profiles = Array.from({ length: 500 }, (_, i) => ({ item_id: `p${i}`, created_by: `u${rnd(420)}`, lifecycle_status: status(), role_wanted_raw: pick([null, "Any", "NA", "Tailor"]), age_masked: null, education_category: pick([null, "10th"]), work_experience: pick([null, "2"]), is_default_geo: pick([true, false, null]) })) satisfies (ExtrasProfile & { item_id: string })[];
const applies = Array.from({ length: 100 }, () => ({ source_item_owner: `u${rnd(420)}`, created_at: day() ?? "bad" }));
const providers = Array.from({ length: 120 }, (_, i) => ({ id: `m${i}`, created_at: day(), onboarded_by_org_id: pick([null, ...coords]), onboarded_via: pick(["link", "voice", "bulk", "jobstack_migration", "self", null]), onboarded_source_id: pick([null, ...links, "deleted"]) })) satisfies ExtrasProvider[];
const postings = Array.from({ length: 300 }, (_, i) => ({ item_id: `j${i}`, created_by: `m${rnd(130)}`, created_at: day(), lifecycle_status: status(), positions: pick([null, 0, 1, 5, 20]), is_default_geo: pick([true, false]), role: pick([null, "NA", "Tailor"]), employer: pick([null, "Shop"]), salary_min: pick([null, 9000]) })) satisfies (ExtrasPosting & { item_id: string })[];

const NUMBER: Record<Metric, (c: ArmCounts) => number> = {
  seekers: c => c.seekers.signedUp, live: c => c.seekers.live, drafts: c => c.seekers.started - c.seekers.live, applied: c => c.seekers.applied, noUsable: c => c.seekers.signedUp - c.seekers.usable,
  msmes: c => c.employers.joined, withLive: c => c.employers.withLiveJob, noLiveJob: c => c.employers.joined - c.employers.withLiveJob,
  posts: c => c.posts.periodLive, vacancies: c => c.posts.periodOpenings, openPosts: c => c.posts.openings, openProfiles: c => c.open.livePeople,
};
const scopes = [null, "2026-12-01T00:00:00Z"].flatMap(from => [null, "2026-12-20T00:00:00Z"].flatMap(to => [null, "voice", "qr", "bulk", "self"].map(source => ({ from, to, source }))));

const arms0 = sumArms([]);
describe("People & Jobs numbers", () => {
  it("each coordinator number equals the records behind it", () => {
    for (const scope of scopes) {
      const arms = districtExtras(users, profiles, applies, postings, providers, coords, scope).arms;
      for (const metric of Object.keys(NUMBER) as Metric[]) {
        const recs = recordsFor(metric, { users, profiles: profiles, applies, postings, providers }, scope, id => id ?? UNATTRIBUTED);
        const n = (rs: typeof recs) => rs.reduce((t, r) => t + (SUMS_OPENINGS.has(metric) ? Number(r.cells.Vacancies) : 1), 0);
        for (const [id, c] of Object.entries(arms)) expect([metric, id, n(recs.filter(r => r.arm === id))]).toEqual([metric, id, NUMBER[metric](c)]);
      }
    }
    expect(sourceOf("jobstack_migration")).toBe("bulk");
  });
  it("inside any pick of coordinators the QR rows, with one row per other way of joining, add up to its Total and match their records", () => {
    for (const scope of scopes) {
      const arms = districtExtras(users, profiles, applies, postings, providers, coords, scope).arms;
      const byCoord = qrArmsByCoord(users, profiles, applies, postings, providers, coords, links, scope);
      for (const ids of [null, ...coords.map(c => [c]), ["c1", "c3"], [UNATTRIBUTED], []]) {
        const rows = qrTotals(byCoord, ids);
        expect(sumArms(Object.values(rows))).toEqual(sumArms(ids ? ids.map(id => arms[id]) : Object.values(arms)));
        for (const metric of Object.keys(NUMBER) as Metric[]) {
          const recs = recordsFor(metric, { users, profiles, applies, postings, providers }, scope, id => id ?? UNATTRIBUTED).filter(r => !ids || ids.includes(r.arm));
          for (const [qr, c] of Object.entries(rows)) {
            expect(links.includes(qr) || !!noQrRow(qr)?.why).toBe(true);
            const n = recs.filter(r => routeOf({ onboarded_source_id: r.qr, onboarded_via: r.via }, new Set(links)) === qr).reduce((t, r) => t + (SUMS_OPENINGS.has(metric) ? Number(r.cells.Vacancies) : 1), 0);
            expect([metric, ids, qr, n]).toEqual([metric, ids, qr, NUMBER[metric](c)]);
          }
        }
      }
    }
  });
  it("QR scan, bot call, self and bulk rows add up to the Total for any pick of coordinators", () => {
    for (const scope of scopes) {
      const byCoord = qrArmsByCoord(users, profiles, applies, postings, providers, coords, links, scope);
      const arms = districtExtras(users, profiles, applies, postings, providers, coords, scope).arms;
      for (const ids of [null, ["c1"], ["c1", "c3"], [UNATTRIBUTED], []]) {
        const rows = qrTotals(byCoord, ids), ways = byWay(rows);
        expect(sumArms(ways.map(w => w.c))).toEqual(sumArms(ids ? ids.map(id => arms[id]) : Object.values(arms)));
        expect(ways.flatMap(w => w.keys).sort()).toEqual(Object.keys(rows).sort());
      }
    }
    expect(byWay(Object.fromEntries(["q1", "no-qr:link", "no-qr:voice", "no-qr:self", "no-qr:jobstack_migration", "no-qr:", "no-qr:fax"].map(k => [k, arms0]))).map(w => [w.way, w.keys.length])).toEqual([["qr", 2], ["voice", 1], ["self", 1], ["bulk", 1], ["other", 2]]);
  });
});
