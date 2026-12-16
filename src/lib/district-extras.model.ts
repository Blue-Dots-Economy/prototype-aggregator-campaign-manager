// Every number on My Blue Dots, per coordinator arm, from one live read. Counts only; no participant rows.
import { addV2Profile, emptyV2Fields, v2DateInScope, type V2Fields, type V2Profile } from "./bluedots-v2.model";

/** Seekers who signed up in the period (cohort), and where that cohort is now. */
export type ArmSeekers = {
  signedUp: number; started: number; live: number; applied: number;
  /** Activity of the live seekers: the four add up to `live`. */
  new7d: number; active: number; atRisk: number; inactive: number;
  /** Field completion across the live profiles of the cohort. */
  fields: V2Fields;
};
/** Employers who joined in the period, and the live job posts those same employers have open now. */
export type ArmEmployers = { joined: number; new7d: number; withLiveJob: number; livePosts: number; openings: number };
/** Job posts open right now, whatever the period; `periodLive`/`periodOpenings` are the live ones created in the period. */
export type CoordPostings = { live: number; draft: number; openings: number; periodLive: number; periodOpenings: number; msmes: number; periodMsmes: number };
export type ArmCounts = { seekers: ArmSeekers; employers: ArmEmployers; posts: CoordPostings };
export type DistrictExtras = {
  arms: Record<string, ArmCounts>;
  /** Live job posts created in the period, and their openings. */
  listings: number; vacancies: number;
};
/** A QR registration link in the district, for the QR filter. */
export type DistrictQr = { id: string; title: string; coordinatorId: string | null };
export type ExtrasUser = { id: string; created_at: string; onboarded_by_org_id: string | null; onboarded_via: string | null; onboarded_source_id?: string | null };
export type ExtrasProfile = Omit<V2Profile, "item_id" | "created_at">;
export type ExtrasApply = { source_item_owner: string; created_at: string };
export type ExtrasPosting = { created_by: string; created_at: string | null; lifecycle_status: string | null; positions: number | null };
export type ExtrasProvider = { id: string; onboarded_by_org_id: string | null; created_at?: string | null; onboarded_source_id?: string | null };
/** `qr` keeps only the seekers and employers who signed up through that QR link. */
type Scope = { from?: string | null; to?: string | null; source?: string | null; qr?: string | null };

const DAY = 86_400_000;
const sourceOf = (s: string | null) => s === "link" ? "qr" : s === "jobstack_migration" ? "bulk" : s;
const armKey = (id: string | null) => id || "unattributed";

export const emptyArm = (): ArmCounts => ({
  seekers: { signedUp: 0, started: 0, live: 0, applied: 0, new7d: 0, active: 0, atRisk: 0, inactive: 0, fields: emptyV2Fields() },
  employers: { joined: 0, new7d: 0, withLiveJob: 0, livePosts: 0, openings: 0 },
  posts: { live: 0, draft: 0, openings: 0, periodLive: 0, periodOpenings: 0, msmes: 0, periodMsmes: 0 },
});

/** Adds arms together; used for organisation rows and district totals so every level sums the same way. */
export function sumArms(list: (ArmCounts | undefined)[]): ArmCounts {
  const t = emptyArm();
  for (const a of list) {
    if (!a) continue;
    for (const k of Object.keys(t.seekers) as (keyof ArmSeekers)[]) if (k !== "fields") t.seekers[k] += a.seekers[k];
    for (const k of Object.keys(t.seekers.fields) as (keyof V2Fields)[]) t.seekers.fields[k] += a.seekers.fields[k];
    for (const k of Object.keys(t.employers) as (keyof ArmEmployers)[]) t.employers[k] += a.employers[k];
    for (const k of Object.keys(t.posts) as (keyof CoordPostings)[]) t.posts[k] += a.posts[k];
  }
  return t;
}

export function districtExtras(users: ExtrasUser[], profiles: ExtrasProfile[], applies: ExtrasApply[], postings: ExtrasPosting[], providers: ExtrasProvider[], coordIds: string[], scope: Scope, now = Date.now()): DistrictExtras {
  const arms: Record<string, ArmCounts> = Object.fromEntries(coordIds.map(id => [id, emptyArm()]));
  const byUser = new Map<string, ExtrasProfile[]>();
  for (const p of profiles) { const l = byUser.get(p.created_by) ?? []; l.push(p); byUser.set(p.created_by, l); }
  const latest = new Map<string, number>();
  for (const a of applies) latest.set(a.source_item_owner, Math.max(latest.get(a.source_item_owner) ?? 0, Date.parse(a.created_at) || 0));

  for (const u of users) {
    const arm = arms[armKey(u.onboarded_by_org_id)];
    if (!arm || !v2DateInScope(u.created_at, scope)) continue;
    if (scope.source && sourceOf(u.onboarded_via) !== scope.source) continue;
    if (scope.qr && u.onboarded_source_id !== scope.qr) continue;
    const s = arm.seekers;
    s.signedUp++;
    const ps = byUser.get(u.id) ?? [];
    const live = ps.filter(p => p.lifecycle_status === "live");
    if (live.length || ps.some(p => p.lifecycle_status === "draft")) s.started++;
    const last = latest.get(u.id) ?? 0;
    if (last) s.applied++;
    if (!live.length) continue;
    s.live++;
    s[Date.parse(u.created_at) >= now - 7 * DAY ? "new7d" : last >= now - 30 * DAY ? "active" : last >= now - 90 * DAY ? "atRisk" : "inactive"]++;
    for (const p of live) addV2Profile(s.fields, p);
  }

  const provs = scope.qr ? providers.filter(p => p.onboarded_source_id === scope.qr) : providers;
  const armOf = new Map(provs.map(p => [p.id, armKey(p.onboarded_by_org_id)]));
  const joined = new Set<string>();
  for (const p of provs) {
    const arm = arms[armKey(p.onboarded_by_org_id)];
    if (!arm || !v2DateInScope(p.created_at ?? null, scope)) continue;
    joined.add(p.id);
    arm.employers.joined++;
    if (Date.parse(p.created_at ?? "") >= now - 7 * DAY) arm.employers.new7d++;
  }
  const withLive = new Set<string>(), anyLive = new Set<string>(), periodLive = new Set<string>();
  let listings = 0, vacancies = 0;
  for (const j of postings) {
    const arm = arms[armOf.get(j.created_by) ?? ""];
    if (!arm) continue;
    if (j.lifecycle_status === "draft") arm.posts.draft++;
    if (j.lifecycle_status !== "live") continue;
    const openings = Math.max(0, Number(j.positions ?? 0));
    arm.posts.live++;
    arm.posts.openings += openings;
    if (!anyLive.has(j.created_by)) { anyLive.add(j.created_by); arm.posts.msmes++; }
    if (joined.has(j.created_by)) {
      if (!withLive.has(j.created_by)) { withLive.add(j.created_by); arm.employers.withLiveJob++; }
      arm.employers.livePosts++;
      arm.employers.openings += openings;
    }
    if (!v2DateInScope(j.created_at, scope)) continue;
    arm.posts.periodLive++;
    if (!periodLive.has(j.created_by)) { periodLive.add(j.created_by); arm.posts.periodMsmes++; }
    arm.posts.periodOpenings += openings;
    listings++;
    vacancies += openings;
  }
  return { arms, listings, vacancies };
}
