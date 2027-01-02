// My Blue Dots, second layer: the records behind each number, Top jobs and Ghaziabad zones.
// Pure functions over the rows the extras read already holds; no names or mobiles of job seekers ever leave here.
import { hasFullLocation } from "./job-location";
import { shownText } from "./no-phones";
import { placeFromPoint, roleGroup, splitOpenings, splitRoles, GZB, ZONES, ZONE_UNKNOWN, NEARBY } from "./district-dashboard.model";
import { hasJobRole, profileChecks, v2DateInScope } from "./bluedots-v2.model";
import { sourceOf, type ExtrasPosting, type ExtrasProfile, type ExtrasProvider, type ExtrasUser } from "./district-extras.model";

/** Feb 2026 import of old JobStack accounts. */
export const JOBSTACK = "jobstack_migration";

/** A live profile someone can be matched on: a real location and at least one of job role, education or experience. */
export function usableProfile(p: ExtrasProfile): boolean {
  if (p.lifecycle_status !== "live") return false;
  const c = profileChecks(p);
  return c.location && (c.role || c.education || c.experience);
}

// ---------- Top jobs ----------
const addName = (names: Set<string>, raw: string) => { const n = shownText(raw).toLowerCase(); if (n) names.add(n); };
export type RoleRow = { role: string; vacancies: number; /** MSMEs with an open post for the role. */ msmes: number; seekers: number; names: string[] };
/** Employers' openings and job seekers' wanted roles, merged into role groups. A post naming several roles shares its openings equally. */
export function topJobs(posts: { created_by: string; role?: string | null; positions: number | null }[], profiles: { created_by: string; role_wanted_raw: string | null }[]): RoleRow[] {
  const rows = new Map<string, { vacancies: number; msmes: Set<string>; seekers: Set<string>; names: Set<string> }>();
  const get = (g: string) => { let r = rows.get(g); if (!r) { r = { vacancies: 0, msmes: new Set(), seekers: new Set(), names: new Set() }; rows.set(g, r); } return r; };
  for (const j of posts) {
    const parts = splitRoles(j.role).map(raw => [raw, roleGroup(raw)] as const).filter((x): x is readonly [string, string] => !!x[1]);
    const shares = splitOpenings(Math.max(0, Number(j.positions ?? 0)), parts.length);
    parts.forEach(([raw, g], i) => { const r = get(g); r.vacancies += shares[i]; r.msmes.add(j.created_by); addName(r.names, raw); });
  }
  for (const p of profiles) for (const raw of splitRoles(p.role_wanted_raw)) {
    const g = roleGroup(raw);
    if (!g) continue;
    const r = get(g);
    r.seekers.add(p.created_by);
    addName(r.names, raw);
  }
  return [...rows].map(([role, r]) => ({ role, vacancies: r.vacancies, msmes: r.msmes.size, seekers: r.seekers.size, names: [...r.names].sort() }));
}

// ---------- Ghaziabad zones ----------
export type ZoneRow = { zone: string; liveProfiles: number; livePosts: number; openings: number };
export const ZONE_ORDER = [...ZONES, NEARBY, ZONE_UNKNOWN];
/** Where Ghaziabad's live profiles and live posts sit, by the dot's own point. Rows with no real point are not placed. */
/** A dot's Ghaziabad zone from its own map point; null when the point is missing or outside Ghaziabad. */
export const zoneOf = (r: { lat?: number | null; lng?: number | null; is_default_geo?: boolean | null }) => { const p = placeFromPoint(r.lat, r.lng, r.is_default_geo); return p?.district === GZB ? p.zone ?? ZONE_UNKNOWN : null; };
export function ghaziabadZones(profiles: (ExtrasProfile & { lat?: number | null; lng?: number | null })[], posts: (ExtrasPosting & { lat?: number | null; lng?: number | null })[]): ZoneRow[] {
  const rows = new Map(ZONE_ORDER.map(z => [z, { zone: z, liveProfiles: 0, livePosts: 0, openings: 0 }]));
  for (const p of profiles) { if (p.lifecycle_status !== "live") continue; const z = zoneOf(p); if (z) rows.get(z)!.liveProfiles++; }
  for (const j of posts) { if (j.lifecycle_status !== "live") continue; const z = zoneOf(j); if (!z) continue; const r = rows.get(z)!; r.livePosts++; r.openings += Math.max(0, Number(j.positions ?? 0)); }
  return [...rows.values()];
}

// ---------- Records behind a number ----------
export type Metric = "seekers" | "live" | "drafts" | "applied" | "noUsable" | "msmes" | "withLive" | "noLiveJob" | "posts" | "vacancies" | "openPosts" | "openProfiles";
export const METRICS: Metric[] = ["seekers", "live", "drafts", "applied", "noUsable", "msmes", "withLive", "noLiveJob", "posts", "vacancies", "openPosts", "openProfiles"];
export const KIND: Record<Metric, "seeker" | "msme" | "post" | "profile"> = { seekers: "seeker", live: "seeker", drafts: "seeker", applied: "seeker", noUsable: "seeker", msmes: "msme", withLive: "msme", noLiveJob: "msme", posts: "post", vacancies: "post", openPosts: "post", openProfiles: "profile" };
/** Numbers that add up the Vacancies of their rows instead of counting rows. */
export const SUMS_OPENINGS = new Set<Metric>(["vacancies", "openPosts"]);
/** Numbers about job posts: in a picked district these are the jobs placed there (`jobArea`). MSME numbers stay by coordinator. */
export const JOB_METRICS = new Set<Metric>(["posts", "vacancies", "openPosts"]);
/** One record: `arm` is the coordinator (or unattributed) it counts under, `qr` its QR link, `via` how they joined; `day` the IST date for sorting. */
export type Rec = { id: string; arm: string; qr: string | null; via: string | null; day: string; cells: Record<string, string | number> };
const ist = (iso: string | null | undefined) => { const t = Date.parse(iso ?? ""); return Number.isFinite(t) ? new Date(t + 5.5 * 3_600_000).toISOString().slice(0, 10) : ""; };
const SOURCE: Record<string, string> = { link: "QR scan", voice: "Bot call", bulk: "Bulk upload", jobstack_migration: "Bulk upload (JobStack, Feb 2026)", self: "Signed up themselves" };
export const listingUrl = (itemId: string) => `https://seekers.rojgarmitra.org.in/public/blue_dot/provider/job_posting_1.0/${encodeURIComponent(itemId)}?network=blue_dot`;
/** Short reference for a person: never their name or mobile. */
export const shortRef = (id: string) => `…${id.slice(-6)}`;

type Scope = { from?: string | null; to?: string | null; source?: string | null };
type Post = ExtrasPosting & { item_id: string };
type Prof = ExtrasProfile & { item_id: string; created_at?: string | null };
/** The rows a number counts, with the same rules as `districtExtras`. Rows in `keep` arms only (null = every arm). */
export function recordsFor(metric: Metric, d: { users: ExtrasUser[]; profiles: Prof[]; applies: { source_item_owner: string }[]; postings: Post[]; providers: (ExtrasProvider & { employer?: string | null })[] }, scope: Scope, armOf: (orgId: string | null) => string | null): Rec[] {
  const byUser = new Map<string, Prof[]>();
  for (const p of d.profiles) { const l = byUser.get(p.created_by) ?? []; l.push(p); byUser.set(p.created_by, l); }
  const applied = new Set(d.applies.map(a => a.source_item_owner));
  const out: Rec[] = [];
  const kind = KIND[metric];
  if (kind === "seeker") {
    for (const u of d.users) {
      const arm = armOf(u.onboarded_by_org_id);
      if (arm === null || !v2DateInScope(u.created_at, scope)) continue;
      if (scope.source && (u.onboarded_via === "link" ? "qr" : u.onboarded_via === JOBSTACK ? "bulk" : u.onboarded_via) !== scope.source) continue;
      const ps = byUser.get(u.id) ?? [];
      const live = ps.some(p => p.lifecycle_status === "live"), started = live || ps.some(p => p.lifecycle_status === "draft"), usable = ps.some(usableProfile);
      const keep = metric === "seekers" || (metric === "live" && live) || (metric === "drafts" && started && !live) || (metric === "applied" && applied.has(u.id)) || (metric === "noUsable" && !usable);
      if (!keep) continue;
      out.push({ id: u.id, arm, qr: u.onboarded_source_id ?? null, via: u.onboarded_via ?? null, day: ist(u.created_at), cells: { "Job seeker": shortRef(u.id), Joined: ist(u.created_at), "Joined through": SOURCE[u.onboarded_via ?? ""] ?? (u.onboarded_via || "—"), Profile: live ? (usable ? "Live, usable" : "Live") : started ? "Draft" : "None", Applied: applied.has(u.id) ? "Yes" : "No" } });
    }
  } else if (kind === "profile") {
    // People live today, whatever the period: one row per person with at least one live profile.
    for (const u of d.users) {
      const arm = armOf(u.onboarded_by_org_id);
      if (arm === null) continue;
      if (scope.source && (u.onboarded_via === "link" ? "qr" : u.onboarded_via === JOBSTACK ? "bulk" : u.onboarded_via) !== scope.source) continue;
      const live = (byUser.get(u.id) ?? []).filter(p => p.lifecycle_status === "live");
      if (!live.length) continue;
      const best = live.find(usableProfile) ?? live[0], c = profileChecks(best);
      out.push({ id: u.id, arm, qr: u.onboarded_source_id ?? null, via: u.onboarded_via ?? null, day: ist(u.created_at), cells: { "Job seeker": shortRef(u.id), Joined: ist(u.created_at) || "—", "Live profiles": live.length, "Job role wanted": shownText(best.role_wanted_raw) || "—", Usable: usableProfile(best) ? "Yes" : "No", Missing: [!c.location && "location", !c.role && "job role", !c.education && "education", !c.experience && "experience"].filter(Boolean).join(", ") || "—" } });
    }
  } else {
    const prov = new Map(d.providers.map(p => [p.id, p] as const));
    const postsOf = new Map<string, Post[]>();
    for (const j of d.postings) { const l = postsOf.get(j.created_by) ?? []; l.push(j); postsOf.set(j.created_by, l); }
    if (kind === "msme") {
      for (const p of d.providers) {
        const arm = armOf(p.onboarded_by_org_id);
        if (arm === null || !v2DateInScope(p.created_at ?? null, scope)) continue;
        const posts = postsOf.get(p.id) ?? [];
        const live = posts.some(j => j.lifecycle_status === "live");
        if ((metric === "withLive" && !live) || (metric === "noLiveJob" && live)) continue;
        const name = posts.find(j => j.employer?.trim())?.employer?.trim();
        out.push({ id: p.id, arm, qr: p.onboarded_source_id ?? null, via: p.onboarded_via ?? null, day: ist(p.created_at), cells: { MSME: shownText(name) || "Name not given", Joined: ist(p.created_at) || "—", "Joined through": SOURCE[p.onboarded_via ?? ""] ?? (p.onboarded_via || "—"), "Job post": live ? "Open" : posts.length ? "Not live yet or closed" : "None", "Live posts": posts.filter(j => j.lifecycle_status === "live").length } });
      }
    } else {
      for (const j of d.postings) {
        if (j.lifecycle_status !== "live") continue;
        if ((metric === "posts" || metric === "vacancies") && !v2DateInScope(j.created_at, scope)) continue;
        const p = prov.get(j.created_by);
        const arm = p ? armOf(p.onboarded_by_org_id) : null;
        if (arm === null || !p) continue;
        const pay = j.salary_min != null || j.salary_max != null ? [j.salary_min, j.salary_max].filter(v => v != null).map(v => Number(v).toLocaleString("en-IN")).join("–") : "";
        const missing = [!hasJobRole(j.role) && "job role", !hasFullLocation(j) && "full location", !(Number(j.positions ?? 0) > 0) && "how many needed", !pay && "pay", !j.employer?.trim() && "company name"].filter(Boolean).join(", ");
        out.push({ id: j.item_id, arm, qr: p.onboarded_source_id ?? null, via: p.onboarded_via ?? null, day: ist(j.created_at), cells: { MSME: shownText(j.employer) || "Name not given", "Job role": shownText(j.role) || "—", Vacancies: Math.max(0, Number(j.positions ?? 0)), Pay: pay || "—", Posted: ist(j.created_at) || "—", Missing: missing || "—", Listing: listingUrl(j.item_id) } });
      }
    }
  }
  // Vacancy numbers list the largest posts first, so one mistyped count stands out; every other list is newest first.
  const size = (r: Rec) => SUMS_OPENINGS.has(metric) ? Number(r.cells.Vacancies) || 0 : 0;
  return out.sort((a, b) => size(b) - size(a) || b.day.localeCompare(a.day) || a.id.localeCompare(b.id));
}

/** Top roles per Ghaziabad zone: the same rows as ghaziabadZones, grouped by zone, then counted like topJobs. */
export function zoneTopJobs<J extends ExtrasPosting & { lat?: number | null; lng?: number | null }, P extends ExtrasProfile & { lat?: number | null; lng?: number | null }>(profiles: P[], posts: J[]): Record<string, RoleRow[]> {
  const by = new Map(ZONE_ORDER.map(z => [z, { posts: [] as J[], profiles: [] as P[] }]));
  for (const p of profiles) { if (p.lifecycle_status !== "live") continue; const z = zoneOf(p); if (z) by.get(z)!.profiles.push(p); }
  for (const j of posts) { if (j.lifecycle_status !== "live") continue; const z = zoneOf(j); if (z) by.get(z)!.posts.push(j); }
  return Object.fromEntries([...by].map(([z, r]) => [z, topJobs(r.posts, r.profiles)]));
}

const TOP = 12;
/** What the Top jobs table leaves out, so it can be matched to the Vacancies card: posts and live job seekers naming no job role, and the roles past the top ones. */
export type TopGap = { noRole: number; smaller: number; smallerRoles: number; seekersNoRole: number };
/** Vacancies beyond the job seekers who want the role; 0 when there are enough. */
export const shortOf = (r: Pick<RoleRow, "vacancies" | "seekers">) => Math.max(0, Math.round(r.vacancies) - r.seekers);
/** The top roles by vacancies, by job seekers and by shortage, without repeats. */
const topOf = (rows: RoleRow[]) => [...new Set([(r: RoleRow) => r.vacancies, (r: RoleRow) => r.seekers, shortOf].flatMap(by => rows.filter(by).sort((a, b) => by(b) - by(a) || a.role.localeCompare(b.role)).slice(0, TOP)))];

/** Top jobs and Ghaziabad zones for the people and posts of one area. Joined through narrows the job seekers only;
 *  jobs never depend on it, like the cards. */
export function topJobsBlock<J extends ExtrasPosting & { lat?: number | null; lng?: number | null }, P extends ExtrasProfile & { lat?: number | null; lng?: number | null }>(
  users: ExtrasUser[], profiles: P[], areaPostings: J[], scope: { from?: string | null; to?: string | null; source?: string | null }, up: boolean,
) {
  const mineUsers = new Set(users.filter(u => !scope.source || sourceOf(u.onboarded_via) === scope.source).map(u => u.id));
  const areaProfiles = profiles.filter(p => mineUsers.has(p.created_by) && p.lifecycle_status === "live");
  const cohort = new Set(users.filter(u => mineUsers.has(u.id) && v2DateInScope(u.created_at, scope)).map(u => u.id));
  const livePosts = areaPostings.filter(j => j.lifecycle_status === "live");
  const periodPosts = livePosts.filter(j => v2DateInScope(j.created_at, scope)), cohortProfiles = areaProfiles.filter(p => cohort.has(p.created_by));
  const all = topJobs(periodPosts, cohortProfiles), shown = topOf(all);
  const vacancies = (rows: { vacancies: number }[]) => rows.reduce((t, r) => t + r.vacancies, 0);
  const people = new Set(cohortProfiles.map(p => p.created_by)), withRole = new Set(cohortProfiles.filter(p => splitRoles(p.role_wanted_raw).some(r => roleGroup(r))).map(p => p.created_by));
  return {
    topJobs: shown,
    topGap: { noRole: Math.round(periodPosts.reduce((t, j) => t + Math.max(0, Number(j.positions ?? 0)), 0) - vacancies(all)), smaller: Math.round(vacancies(all) - vacancies(shown)), smallerRoles: all.length - shown.length, seekersNoRole: people.size - withRole.size } satisfies TopGap,
    zones: up ? ghaziabadZones(cohortProfiles, periodPosts) : null,
    zoneTop: up ? Object.fromEntries(Object.entries(zoneTopJobs(cohortProfiles, periodPosts)).map(([z, r]) => [z, topOf(r)])) : null,
  };
}
