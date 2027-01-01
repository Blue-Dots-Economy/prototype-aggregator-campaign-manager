import { readFileSync } from "node:fs";
import { districtExtras, qrArmsByCoord, qrTotals, byWay, sumArms, postsByArea, coverageOf, withoutTestAccounts, coordinatorDistricts, programmeDistrict, upDistrictOf, UNATTRIBUTED, type ArmCounts } from "../src/lib/district-extras.model";
import { recordsFor, topJobsBlock, SUMS_OPENINGS, type Metric } from "../src/lib/bluedots-records.model";
import { jobArea } from "../src/lib/district-dashboard.model";
import { v2TimeRange } from "../src/lib/bluedots-v2.model";
import { areaTotal, placedArms } from "../src/components/user/placed-jobs";

const D = process.argv[2];
const load = (f: string) => { const r = JSON.parse(readFileSync(`${D}/mcp-claude_ai_Supabase-execute_sql-${f}.txt`, "utf8")).result as string; const a = r.indexOf("\n[{"), b = r.lastIndexOf("}]\n"); return JSON.parse(r.slice(a + 1, b + 2))[0]; };
const iso = (ms: string) => ms ? new Date(Number(ms)).toISOString() : (null as unknown as string);
const nn = (s: string) => s === "" ? null : s;
const num = (s: string) => s === "" ? null : Number(s);
const bool = (s: string) => s === "" ? null : s === "true";
const U = (load("xsbymrqemlqo").u as string).split("\n").map(l => l.split("|"));
const allUsers = U.map(([id, at, org, via, src, dom]) => ({ id, created_at: iso(at), onboarded_by_org_id: nn(org), onboarded_via: via === "~" ? null : via, onboarded_source_id: nn(src), dom }));
const users0 = allUsers.filter(u => u.dom.includes("s")), providers0 = allUsers.filter(u => u.dom.includes("p"));
const profiles0 = (load("xnnpoitkrjcw").p as string).split("\n").map(l => { const [item_id, created_by, st, role, age, edu, exp, def, lat, lng] = l.split("|"); return { item_id, created_by, created_at: null, lifecycle_status: st === "~" ? null : st, role_wanted_raw: role === "\\N" ? null : role, age_masked: age ? "x" : null, education_category: edu ? "x" : null, work_experience: exp ? "x" : null, is_default_geo: bool(def), lat: num(lat), lng: num(lng) }; });
const postings0 = (load("zlxhcktvawmt").j as string).split("\n").map(l => { const [item_id, created_by, at, st, pos, def, smin, smax, role, emp, lat, lng] = l.split("|"); return { item_id, created_by, created_at: at ? iso(at) : null, lifecycle_status: st === "~" ? null : st, positions: num(pos), is_default_geo: bool(def), salary_min: num(smin), salary_max: num(smax), role: role === "\\N" ? null : role, employer: emp ? "x" : null, lat: num(lat), lng: num(lng) }; });
const X = JSON.parse(load("bxdsjskjpolj").x);
const applies0 = (X.applies as string).split("\n").map(l => { const [o, at] = l.split("|"); return { source_item_owner: o, created_at: at ? iso(at) : "" , action_id: "" }; });
const links = X.links as { id: string; c: string | null; d: string | null }[];
const arms = X.arms as { c: string; cn: string; o: string; on: string }[];
const armIds = arms.map(a => a.c);
console.log("rows", { users: users0.length, providers: providers0.length, profiles: profiles0.length, postings: postings0.length, applies: applies0.length, links: links.length, arms: armIds.length, known: X.known.length, jobItems: X.jobitem });

const clean = withoutTestAccounts({ users: users0, providers: providers0, profiles: profiles0, applies: applies0, postings: postings0 }, X.known, armIds);
const allArms = new Set(armIds);
const listed = <T extends { onboarded_by_org_id: string | null }>(r: T): T => r.onboarded_by_org_id && !allArms.has(r.onboarded_by_org_id) ? { ...r, onboarded_by_org_id: null } : r;
const users = clean.users.map(listed), providers = clean.providers.map(listed), profiles = clean.profiles, applies = clean.applies, postings = clean.postings;
const mine = new Set(providers.map(p => p.id)), areaPostings = postings.filter(j => mine.has(j.created_by));
const qrIds = links.map(l => l.id);
console.log("test accounts left out", { users: users0.length - clean.users.length, providers: providers0.length - clean.providers.length, postings: postings0.length - clean.postings.length });
console.log("coverage", coverageOf(clean.users, clean.providers, clean.postings, clean.profiles, allArms));

const NUMBER: Record<Metric, (c: ArmCounts) => number> = {
  seekers: c => c.seekers.signedUp, live: c => c.seekers.live, drafts: c => c.seekers.started - c.seekers.live, applied: c => c.seekers.applied, noUsable: c => c.seekers.signedUp - c.seekers.usable,
  msmes: c => c.employers.joined, withLive: c => c.employers.withLiveJob, noLiveJob: c => c.employers.joined - c.employers.withLiveJob,
  posts: c => c.posts.periodLive, vacancies: c => c.posts.periodOpenings, openPosts: c => c.posts.openings, openProfiles: c => c.open.livePeople,
};
const now = Date.parse("2027-01-01T12:00:00+05:30");
const periods: [string, { from: string | null; to: string | null }][] = [["All time", { from: null, to: null }], ["Last 15 days", { ...v2TimeRange("last_15_days", now), to: null }], ["Last month (Dec 2026)", v2TimeRange("last_month", now)], ["Today", { ...v2TimeRange("today", now), to: null }]];
let fails = 0; const bad = (what: string, a: unknown, b: unknown) => { fails++; if (fails < 30) console.log("MISMATCH", what, a, b); };
const coordIds = [...allArms];
const districtOf: Record<string, string> = coordinatorDistricts(links.map(l => ({ coordinator_org_id: l.c, district: l.d })), new Map());
const dist = (c: string) => { const a = arms.find(x => x.c === c)!; return programmeDistrict(districtOf[c] ?? upDistrictOf(a.cn) ?? upDistrictOf(a.on)) ?? "other"; };
const armOf = (id: string | null) => { const a = id || UNATTRIBUTED; return a === UNATTRIBUTED || allArms.has(a) ? a : null; };

for (const [label, range] of periods) for (const source of [null, "voice", "qr", "bulk", "self"]) {
  const scope = { ...range, source };
  const qrArms = qrArmsByCoord(users, profiles, applies, postings, providers, coordIds, qrIds, scope, now);
  const page = Object.fromEntries([...coordIds, UNATTRIBUTED].map(id => [id, sumArms(Object.values(qrArms[id] ?? {}))]));
  const direct = districtExtras(users, profiles, applies, postings, providers, coordIds, scope, now).arms;
  const total = sumArms(Object.values(page));
  if (JSON.stringify(sumArms(Object.values(direct))) !== JSON.stringify(total)) bad(`${label} ${source} arms vs direct`, 0, 0);
  const ways = byWay(qrTotals(qrArms, null));
  if (JSON.stringify(sumArms(ways.map(w => w.c))) !== JSON.stringify(total)) bad(`${label} ${source} ways`, 0, 0);
  for (const metric of Object.keys(NUMBER) as Metric[]) {
    const recs = recordsFor(metric, { users, profiles, applies, postings: areaPostings, providers }, scope, armOf);
    const w = (r: typeof recs[number]) => SUMS_OPENINGS.has(metric) ? Number(r.cells.Vacancies) || 0 : 1;
    const byArm = new Map<string, number>(); for (const r of recs) byArm.set(r.arm, (byArm.get(r.arm) ?? 0) + w(r));
    for (const [id, c] of Object.entries(page)) if ((byArm.get(id) ?? 0) !== NUMBER[metric](c)) bad(`${label} ${source} ${metric} ${id}`, byArm.get(id) ?? 0, NUMBER[metric](c));
  }
  const ap = postsByArea(postings, providers, coordIds, qrIds, scope, jobArea, now);
  const jobSum = Object.keys(ap).reduce((t, a) => t + areaTotal(ap[a]).periodOpenings, 0), postSum = Object.keys(ap).reduce((t, a) => t + areaTotal(ap[a]).periodLive, 0);
  if (jobSum !== total.posts.periodOpenings || postSum !== total.posts.periodLive) bad(`${label} ${source} district job rows vs Total`, [postSum, jobSum], [total.posts.periodLive, total.posts.periodOpenings]);
  for (const a of Object.keys(ap)) {
    const recs = recordsFor("vacancies", { users, profiles, applies, postings: areaPostings.filter(j => jobArea(j) === a), providers }, scope, armOf);
    if (recs.reduce((t, r) => t + Number(r.cells.Vacancies), 0) !== areaTotal(ap[a]).periodOpenings || recs.length !== areaTotal(ap[a]).periodLive) bad(`${label} ${source} district drawer ${a}`, recs.length, areaTotal(ap[a]).periodLive);
    const keep = new Set(coordIds.filter(c => dist(c) === a));
    const placed = sumArms(Object.values(placedArms(page, ap[a], keep)));
    if (placed.posts.periodOpenings !== areaTotal(ap[a]).periodOpenings) bad(`${label} ${source} picked ${a} total`, placed.posts.periodOpenings, areaTotal(ap[a]).periodOpenings);
  }
  const top = topJobsBlock(users, profiles, areaPostings, scope, true);
  const shown = Math.round(top.topJobs.reduce((t, r) => t + r.vacancies, 0));
  if (Math.abs(shown + top.topGap.smaller + top.topGap.noRole - total.posts.periodOpenings) > 1) bad(`${label} ${source} top jobs gap`, shown + top.topGap.smaller + top.topGap.noRole, total.posts.periodOpenings);
  const zones = top.zones!; const zp = zones.reduce((t, z) => t + z.livePosts, 0);
  if (zp > total.posts.periodLive) bad(`${label} ${source} zones > posts`, zp, total.posts.periodLive);
  if (!source) {
    const s = total.seekers, e = total.employers, p = total.posts;
    console.log(`\n== All UP · ${label}`);
    console.log({ "MSMEs joined": e.joined, "with live job": e.withLiveJob, "Job posts": p.periodLive, Vacancies: p.periodOpenings, "vacancies open today": p.openings, "full location %": p.periodLive ? Math.round(p.periodLocated / p.periodLive * 100) : "-", "min schema %": p.periodLive ? Math.round(p.periodMin / p.periodLive * 100) : "-",
      "Job seekers joined": s.signedUp, "Joined and live now": s.live, usable: s.usable, Applied: s.applied, "live job seekers today": total.open.livePeople, "No coordinator: MSMEs": page[UNATTRIBUTED].employers.joined, "No coordinator: seekers": page[UNATTRIBUTED].seekers.signedUp });
    console.log("ways", Object.fromEntries(ways.map(w => [w.name, [w.c.seekers.signedUp, w.c.employers.joined, w.c.posts.periodOpenings]])));
    console.log("jobs by district [posts, vacancies]", Object.fromEntries(Object.keys(ap).map(a => [a, [areaTotal(ap[a]).periodLive, areaTotal(ap[a]).periodOpenings]])));
    const byD: Record<string, [number, number]> = {}; for (const c of coordIds) { const d = dist(c); byD[d] ??= [0, 0]; byD[d][0] += page[c].seekers.signedUp; byD[d][1] += page[c].employers.joined; }
    console.log("seekers, MSMEs by coordinator district", byD);
    console.log("top jobs gap", top.topGap, "top3", top.topJobs.slice(0, 3).map(r => [r.role, Math.round(r.vacancies), r.seekers]));
  }
}
console.log("\nMISMATCHES:", fails);
