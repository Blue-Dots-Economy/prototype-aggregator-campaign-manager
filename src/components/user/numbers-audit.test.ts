// Audit (1 Jan 2027): job numbers placed by the job's own map point add up everywhere they show.
import { describe, expect, it } from "vitest";
import { districtExtras, postsByArea, qrArmsByCoord, qrTotals, byWay, sumArms, UNATTRIBUTED, type ExtrasPosting, type ExtrasProvider, type ExtrasUser, type ExtrasProfile } from "@/lib/district-extras.model";
import { recordsFor, topJobsBlock } from "@/lib/bluedots-records.model";
import { jobArea } from "@/lib/district-dashboard.model";
import { areaTotal, placedArms, placedQrArms } from "./placed-jobs";

let seed = 11;
const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
const pick = <T,>(a: T[]) => a[rnd(a.length)];
const day = () => pick([null, ...Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i, rnd(24))).toISOString())]);
const coords = ["c1", "c2", "c3"], links = ["q1", "q2"];
const points: [number | null, number | null][] = [[null, null], [28.67, 77.45], [28.6, 77.4], [26.85, 80.95], [26.45, 80.33], [25.3, 82.99], [27.2, 78.0], [0, 0]];
const users = Array.from({ length: 200 }, (_, i) => ({ id: `u${i}`, created_at: day() as string, onboarded_by_org_id: pick([null, ...coords]), onboarded_via: pick(["link", "voice", "self"]), onboarded_source_id: pick([null, ...links]) })) satisfies ExtrasUser[];
const profiles = Array.from({ length: 250 }, (_, i) => ({ item_id: `p${i}`, created_by: `u${rnd(210)}`, lifecycle_status: pick(["live", "draft"]), role_wanted_raw: pick([null, "Tailor", "Driver, Cook"]), age_masked: null, education_category: null, work_experience: null, is_default_geo: pick([true, false]) })) satisfies (ExtrasProfile & { item_id: string })[];
const providers = Array.from({ length: 80 }, (_, i) => ({ id: `m${i}`, created_at: day(), onboarded_by_org_id: pick([null, ...coords]), onboarded_via: pick(["link", "voice", "self"]), onboarded_source_id: pick([null, ...links]) })) satisfies ExtrasProvider[];
const postings = Array.from({ length: 400 }, (_, i) => { const [lat, lng] = pick(points); return { item_id: `j${i}`, created_by: `m${rnd(90)}`, created_at: day(), lifecycle_status: pick(["live", "live", "draft", "closed"]), positions: pick([null, 0, 1, 3, 40]), is_default_geo: lat === null ? true : pick([false, false, true]), lat, lng, role: pick([null, "NA", "Tailor", "Driver / Cook"]), employer: pick([null, "Shop"]), salary_min: pick([null, 9000]) }; }) satisfies (ExtrasPosting & { item_id: string })[];
const scopes = [{}, { from: "2026-12-01T00:00:00Z" }, { from: "2026-11-10T00:00:00Z", to: "2026-12-20T00:00:00Z" }];
const JOB = ["live", "draft", "openings", "periodLive", "periodOpenings", "periodLocated", "periodRole", "periodPositions", "periodPay", "periodMin", "total", "located"] as const;
const jobsOf = (p: ReturnType<typeof areaTotal>) => Object.fromEntries(JOB.map(k => [k, p[k]]));

describe("numbers audit: jobs by their own place", () => {
  it("district rows' job numbers add up to the Total, and each equals the records its drawer lists", () => {
    for (const scope of scopes) {
      const arms = districtExtras(users, profiles, [], postings, providers, coords, scope).arms;
      const ap = postsByArea(postings, providers, coords, links, scope, jobArea);
      const total = sumArms(Object.values(arms)).posts;
      const rows = Object.keys(ap).map(a => areaTotal(ap[a]));
      const add = rows.reduce((t, p) => ({ ...t, ...Object.fromEntries(JOB.map(k => [k, (t[k] ?? 0) + p[k]])) }), {} as Record<string, number>);
      expect(add).toEqual(jobsOf(total));
      for (const a of Object.keys(ap)) {
        const recs = (m: "posts" | "vacancies") => recordsFor(m, { users, profiles, applies: [], postings: postings.filter(j => jobArea(j) === a), providers }, scope, id => id ?? UNATTRIBUTED);
        expect([a, recs("posts").length, recs("vacancies").reduce((t, r) => t + Number(r.cells.Vacancies), 0)]).toEqual([a, areaTotal(ap[a]).periodLive, areaTotal(ap[a]).periodOpenings]);
      }
    }
  });
  it("a picked district: its Total, its rows and its How they joined rows give the same job numbers", () => {
    for (const scope of scopes) {
      const arms = districtExtras(users, profiles, [], postings, providers, coords, scope).arms;
      const qrArms = qrArmsByCoord(users, profiles, [], postings, providers, coords, links, scope);
      const ap = postsByArea(postings, providers, coords, links, scope, jobArea);
      for (const a of Object.keys(ap)) for (const keep of [new Set<string>(), new Set(["c1"]), new Set(coords)]) {
        const placed = placedArms(arms, ap[a], keep), placedQr = placedQrArms(qrArms, ap[a], keep);
        const total = sumArms(Object.values(placed));
        expect(jobsOf(total.posts)).toEqual(jobsOf(areaTotal(ap[a])));
        expect(jobsOf(sumArms(byWay(qrTotals(placedQr, null)).map(w => w.c)).posts)).toEqual(jobsOf(total.posts));
        // MSMEs and job seekers stay with the district's own coordinators only.
        expect(total.employers.joined).toBe(sumArms([...keep].map(id => arms[id])).employers.joined);
        expect(total.seekers.signedUp).toBe(sumArms([...keep].map(id => arms[id])).seekers.signedUp);
      }
    }
  });
  it("Top jobs vacancies plus what it leaves out equal the Vacancies card", () => {
    for (const scope of scopes) {
      const arms = districtExtras(users, profiles, [], postings, providers, coords, scope).arms;
      const mine = new Set(providers.map(p => p.id));
      const top = topJobsBlock(users, profiles, postings.filter(j => mine.has(j.created_by)), scope, true);
      const card = sumArms(Object.values(arms)).posts.periodOpenings;
      const shown = top.topJobs.reduce((t, r) => t + r.vacancies, 0);
      expect(Math.round(shown) + top.topGap.smaller + top.topGap.noRole).toBe(card);
    }
  });
});
