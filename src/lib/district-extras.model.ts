// District-level counts agreed in the 14 Dec inbound-campaigns call. Counts only; no participant rows.
import { v2DateInScope } from "./bluedots-v2.model";

export type DistrictExtras = {
  accounts: number; people: number; noLiveProfile: number;
  profiles: number; missingLocation: number;
  listings: number; vacancies: number;
  /** Postings open right now per coordinator arm, whatever the period filter. */
  byCoord: Record<string, CoordPostings>;
  /** Employers who joined in the period, and the live job posts those same employers have open now. */
  employers: { total: number; withLiveJob: number; livePosts: number; openings: number };
};
export type CoordPostings = { live: number; draft: number; openings: number };
export type ExtrasUser = { id: string; created_at: string; onboarded_by_org_id: string | null; onboarded_via: string | null };
export type ExtrasProfile = { created_by: string; lifecycle_status: string | null; is_default_geo: boolean | null };
export type ExtrasPosting = { created_by: string; created_at: string | null; lifecycle_status: string | null; positions: number | null };
export type ExtrasProvider = { id: string; onboarded_by_org_id: string | null; created_at?: string | null };
type Scope = { from?: string | null; to?: string | null; source?: string | null };

const sourceOf = (s: string | null) => s === "link" ? "qr" : s === "jobstack_migration" ? "bulk" : s;

/** Same arm and window rules as the V2 seeker projection (aggregateV2Seekers). */
export function districtExtras(users: ExtrasUser[], profiles: ExtrasProfile[], postings: ExtrasPosting[], providers: ExtrasProvider[], coordIds: string[], scope: Scope): DistrictExtras {
  const arms = new Set(coordIds);
  const byUser = new Map<string, ExtrasProfile[]>();
  for (const p of profiles) { const l = byUser.get(p.created_by) ?? []; l.push(p); byUser.set(p.created_by, l); }
  const out: DistrictExtras = { accounts: 0, people: 0, noLiveProfile: 0, profiles: 0, missingLocation: 0, listings: 0, vacancies: 0, byCoord: {}, employers: { total: 0, withLiveJob: 0, livePosts: 0, openings: 0 } };
  for (const u of users) {
    if (!arms.has(u.onboarded_by_org_id || "unattributed") || !v2DateInScope(u.created_at, scope)) continue;
    if (scope.source && sourceOf(u.onboarded_via) !== scope.source) continue;
    out.accounts++;
    const eligible = (byUser.get(u.id) ?? []).filter(p => p.lifecycle_status === "live" || p.lifecycle_status === "draft");
    if (!eligible.some(p => p.lifecycle_status === "live")) out.noLiveProfile++;
    if (eligible.length) out.people++;
    out.profiles += eligible.length;
    out.missingLocation += eligible.filter(p => p.is_default_geo !== false).length;
  }
  const armOf = new Map(providers.map(p => [p.id, p.onboarded_by_org_id || "unattributed"]));
  const joined = new Set(providers.filter(p => arms.has(p.onboarded_by_org_id || "unattributed") && v2DateInScope(p.created_at ?? null, scope)).map(p => p.id));
  const withLive = new Set<string>();
  for (const j of postings) {
    const arm = armOf.get(j.created_by);
    if (!arm || !arms.has(arm)) continue;
    const c = out.byCoord[arm] ??= { live: 0, draft: 0, openings: 0 };
    if (j.lifecycle_status === "draft") c.draft++;
    if (j.lifecycle_status !== "live") continue;
    c.live++;
    c.openings += Math.max(0, Number(j.positions ?? 0));
    if (joined.has(j.created_by)) { withLive.add(j.created_by); out.employers.livePosts++; out.employers.openings += Math.max(0, Number(j.positions ?? 0)); }
    if (!v2DateInScope(j.created_at, scope)) continue;
    out.listings++;
    out.vacancies += Math.max(0, Number(j.positions ?? 0));
  }
  out.employers.total = joined.size;
  out.employers.withLiveJob = withLive.size;
  return out;
}