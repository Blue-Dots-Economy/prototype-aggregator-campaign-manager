import { blueDotsClient } from "./blue-dots-auth.server";
import { rpcRollupRows } from "./rollup.server";
import { rollupFromCounts, resolveAggregator, type ArmCounts } from "./rollup.model";
import { readAll } from "./bluedots-v2.server";
import { JOB } from "./market-map.model";
import { applyLeave, ghaziabadZones, recordsFor, topJobs, zoneTopJobs, SUMS_OPENINGS, type Leave, type Metric, type Rec, type RoleRow, type ZoneRow } from "./bluedots-records.model";
import { loadCoordinatorQrs } from "./scoped-seekers.server";
import { v2DateInScope } from "./bluedots-v2.model";
import { coordinatorDistricts, coverageOf, districtExtras, extrasTrend, isJfcAreaPlace, upDistrictOf, NO_QR, UNATTRIBUTED, qrFieldStats, type Coverage, type DistrictExtras, type DistrictQr, type QrFields, type Trend, type ExtrasApply, type ExtrasPosting, type ExtrasProfile, type ExtrasProvider, type ExtrasUser } from "./district-extras.model";

// shortcut: QR names are cached per district for 10 minutes, so a QR created meanwhile shows its raw title until then.
const QR_TTL = 10 * 60_000;
const qrCache = new Map<string, { at: number; titles: Map<string, string>; locDistrict: Map<string, string>; areaCoords: Set<string> }>();
/** QR names come from the same RPC as the QR dialog; a coordinator whose RPC fails keeps the raw column as a fallback. */
async function qrNames(instance: string, qrCoords: string[]) {
  const hit = qrCache.get(instance);
  if (hit && Date.now() - hit.at < QR_TTL) return hit;
  const titles = new Map<string, string>(), locDistrict = new Map<string, string>(), areaCoords = new Set<string>();
  let next = 0, failed = false;
  await Promise.all(Array.from({ length: Math.min(5, qrCoords.length) }, async () => {
    while (next < qrCoords.length) {
      const c = qrCoords[next++];
      try { for (const q of await loadCoordinatorQrs(instance, c)) { titles.set(q.linkId, q.title); const d = upDistrictOf(q.location); if (d && !locDistrict.has(c)) locDistrict.set(c, d); if (isJfcAreaPlace(q.location)) areaCoords.add(c); } }
      catch (error) { failed = true; console.error("Couldn't load QR names", { instance, coordinatorId: c, error }); }
    }
  }));
  const out = { at: Date.now(), titles, locDistrict, areaCoords };
  // A partial read is not cached, so the next load retries the coordinators that failed.
  if (!failed) qrCache.set(instance, out);
  return out;
}

// The from/to/source/qr scope is applied in memory, so every filter change and every parallel call
// (Results asks twice per instance) reads the same tables. Share one read per instance for 2 minutes.
const RAW_TTL_MS = 2 * 60_000;
// Only finished reads are shared: on Workers a request cannot await a promise another request started
// ("This promise was created by a request that has since ended"). A failed read is never kept.
// shortcut: two loads that start together both read the tables; fine at current traffic.
const rawCache = new Map<string, { at: number; data: Awaited<ReturnType<typeof readRaw>> }>();
// fresh: the page's Refresh button skips the shared read and replaces it.
async function loadRaw(instance: string, fresh = false) {
  const hit = rawCache.get(instance);
  // fresh still reuses a read under 15 s old, so repeated Refresh clicks cannot hammer the tables.
  if (hit && Date.now() - hit.at < (fresh ? 15_000 : RAW_TTL_MS)) return hit.data;
  const data = await readRaw(instance);
  rawCache.set(instance, { at: Date.now(), data });
  return data;
}

async function readRaw(instance: string) {
  const db = blueDotsClient(instance);
  const usersP = readAll<ExtrasUser>("id", (lastKey, size) => {
    let q = db.from("bluedot_users").select("id,created_at,onboarded_by_org_id,onboarded_via,onboarded_source_id").eq("instance", instance).contains("domains", ["seeker"]);
    if (lastKey) q = q.gt("id", lastKey);
    return q.order("id").limit(size);
  }, 1000, 1000);
  const profilesP = readAll<ExtrasProfile & { item_id: string; created_at: string | null; lat: number | null; lng: number | null }>("item_id", (lastKey, size) => {
    let q = db.from("bluedot_seeker_profiles").select("item_id,created_by,created_at,lifecycle_status,role_wanted_raw,age_masked,education_category,work_experience,is_default_geo,lat,lng").eq("instance", instance);
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(size);
  }, 1000, 1000);
  const appliesP = readAll<ExtrasApply & { action_id: string }>("action_id", (lastKey, size) => {
    let q = db.from("bluedot_item_actions").select("action_id,source_item_owner,created_at").eq("instance", instance).eq("action_type", "apply");
    if (lastKey) q = q.gt("action_id", lastKey);
    return q.order("action_id").limit(size);
  }, 1000, 1000);
  const providersP = readAll<ExtrasProvider & { onboarded_via: string | null }>("id", (lastKey, size) => {
    let q = db.from("bluedot_users").select("id,created_at,onboarded_by_org_id,onboarded_source_id,onboarded_via").eq("instance", instance).contains("domains", ["provider"]);
    if (lastKey) q = q.gt("id", lastKey);
    return q.order("id").limit(size);
  }, 1000, 1000);
  const postingsP = readAll<ExtrasPosting & { item_id: string }>("item_id", (lastKey, size) => {
    let q = db.from("bluedot_job_postings").select("item_id,created_by,created_at,lifecycle_status,positions,is_default_geo,salary_min,salary_max").eq("instance", instance);
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(size);
  }, 1000, 1000);
  // select("*"): the title column name is only known from the QR RPC output, so map it here.
  const linksP = readAll<{ link_id: string; coordinator_org_id: string | null; title?: string | null; name?: string | null; district?: string | null }>("link_id", (lastKey, size) => {
    let q = db.from("bluedot_registration_links").select("*").eq("instance", instance);
    if (lastKey) q = q.gt("link_id", lastKey);
    return q.order("link_id").limit(size);
  }, 1000, 1000);
  // Job role, company name and point of each posting live in the item state (same columns as the market map).
  const jobInfoP = readAll<{ item_id: string; role: string | null; employer: string | null; lat: number | null; lng: number | null }>("item_id", (lastKey, size) => {
    let q = db.from("bluedot_items").select("item_id,lat,lng,role:item_state->>role,employer:item_state->>jobProviderName").eq("instance", instance).eq("item_type", JOB);
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(size);
  }, 1000, 1000);
  const armsP = rpcRollupRows(db, { p_instance: instance });
  const [users, profiles, applies, providers, rawPostings, links, arms, jobInfo] = await Promise.all([usersP, profilesP, appliesP, providersP, postingsP, linksP, armsP, jobInfoP]);
  if (arms.error) throw new Error("Couldn't load district hierarchy");
  const info = new Map(jobInfo.map(j => [j.item_id, j] as const));
  const postings = rawPostings.map(j => { const i = info.get(j.item_id); return { ...j, role: i?.role ?? null, employer: i?.employer ?? null, lat: i?.lat ?? null, lng: i?.lng ?? null }; });
  return { users, profiles, applies, providers, postings, links, arms };
}

/** Coordinators placed in Ghaziabad or Noida: a QR district field or QR location there, or the place in the coordinator's or organisation's name.
 *  A JFC login in UP reads only these arms. A QR read that fails leaves its coordinator out (fails closed). */
export async function jfcAreaCoords(instance: string): Promise<Set<string>> {
  const { links, arms } = await loadRaw(instance);
  if (arms.error) throw new Error("Couldn't load district hierarchy");
  const out = new Set<string>(links.filter(l => l.coordinator_org_id && isJfcAreaPlace(l.district)).map(l => l.coordinator_org_id as string));
  for (const a of (arms.data ?? []) as { coordinator_org_id: string; coordinator_org_name?: string | null; org_name?: string | null }[]) {
    if (isJfcAreaPlace(a.coordinator_org_name) || isJfcAreaPlace(a.org_name)) out.add(a.coordinator_org_id);
  }
  const { areaCoords } = await qrNames(instance, [...new Set(links.map(l => l.coordinator_org_id).filter((c): c is string => !!c))]);
  for (const c of areaCoords) out.add(c);
  return out;
}

export type LoadedExtras = DistrictExtras & { qrs: DistrictQr[]; qrArms: DistrictExtras["arms"]; qrFields: Record<string, QrFields>; coordDistricts: Record<string, string>; trend: Trend; readAt: number;
  /** Top roles: posts and profiles of the period, and everything open today. */ topJobs: { period: RoleRow[]; open: RoleRow[] };
  /** Ghaziabad by zone (UP only): the period's rows (same as Top jobs "New in") and everything open today. */ zones: { period: ZoneRow[]; open: ZoneRow[] } | null;
  /** Top roles per Ghaziabad zone (UP only), for the zone chips in Top jobs. */ zoneTop: { period: Record<string, RoleRow[]>; open: Record<string, RoleRow[]> } | null;
  /** Companies left out by the 100+ openings filter. */ bigLeftOut: number;
  /** Full-district logins only: what no number could place (null for area-limited logins). */ coverage: Coverage | null };
const TOP = 12;
const topOf = (rows: RoleRow[]) => [...rows.filter(r => r.vacancies).sort((a, b) => b.vacancies - a.vacancies || a.role.localeCompare(b.role)).slice(0, TOP), ...rows.filter(r => r.seekers).sort((a, b) => b.seekers - a.seekers || a.role.localeCompare(b.role)).slice(0, TOP)].filter((r, i, all) => all.findIndex(x => x.role === r.role) === i);
/** The raw rows of one login's area after the leave-out filters: the single input of every number on the page. */
async function scopedRows(instance: string, area: string[] | null | undefined, leave: Leave, fresh = false) {
  const raw = await loadRaw(instance, fresh);
  if (raw.arms.error) throw new Error("Couldn't load district hierarchy");
  // Company size is a district-wide fact, so the filters run before the area is cut.
  const left = applyLeave(raw.users, raw.providers, raw.postings, leave);
  const allowed = area ? new Set(area) : null;
  const inArea = (id: string | null | undefined) => !allowed || (!!id && allowed.has(id));
  const allArms = new Set(((raw.arms.data ?? []) as { coordinator_org_id: string }[]).map(a => a.coordinator_org_id));
  // Full view: a sign-up naming a coordinator id missing from the hierarchy counts under "No coordinator on record"
  // instead of nowhere. Area-limited logins never see it (their inArea check drops it).
  const listed = <T extends { onboarded_by_org_id: string | null }>(r: T): T => !allowed && r.onboarded_by_org_id && !allArms.has(r.onboarded_by_org_id) ? { ...r, onboarded_by_org_id: null } : r;
  const users = left.users.filter(u => inArea(u.onboarded_by_org_id)).map(listed);
  const providers = left.providers.filter(p => inArea(p.onboarded_by_org_id)).map(listed);
  const mine = new Set(providers.map(p => p.id));
  const coordIds = [...allArms].filter(inArea);
  const coverage: Coverage | null = allowed ? null : coverageOf(raw.users, raw.providers, raw.postings, raw.profiles, allArms);
  return { raw, users, providers, postings: left.postings, areaPostings: left.postings.filter(j => mine.has(j.created_by)), coordIds, inArea, bigLeftOut: left.bigLeftOut, coverage };
}
export async function loadDistrictExtras(instance: string, scope: { from?: string | null; to?: string | null; source?: string | null; qr?: string | null }, area?: string[] | null, fresh = false, leave: Leave = {}): Promise<LoadedExtras> {
  const rows = await scopedRows(instance, area, leave, fresh);
  const raw = rows.raw;
  // When the shared table read started: the page's "Read HH:MM" time.
  const readAt = rawCache.get(instance)?.at ?? Date.now();
  if (raw.arms.error) throw new Error("Couldn't load district hierarchy");
  // An area-limited login (JFC in UP) counts only people, employers and QR codes of its own coordinators.
  const { profiles, applies } = raw;
  const { users, providers, postings, coordIds, inArea } = rows;
  const links = raw.links.filter(l => inArea(l.coordinator_org_id));
  // Always the full district list: qrNames caches one result per instance for every login.
  const { titles, locDistrict } = await qrNames(instance, [...new Set(raw.links.map(l => l.coordinator_org_id).filter((c): c is string => !!c))]);
  // District per coordinator from its QR links' district field, QR location as the fallback; the page falls back to names.
  const coordDistricts = coordinatorDistricts(links, new Map([...locDistrict].filter(([c]) => inArea(c))));
  const qrs = links.map(l => ({ id: l.link_id, title: titles.get(l.link_id) ?? ((l.title ?? l.name ?? "").trim() || "Untitled QR"), coordinatorId: l.coordinator_org_id }));
  const qrArms = districtExtras(users, profiles, applies, postings, providers, [...qrs.map(q => q.id), NO_QR], scope, undefined, "qr").arms;
  const trend = extrasTrend(users, profiles, providers, new Set(coordIds), scope);
  // Top jobs and zones read the same people and posts as the cards: this area, after the filters.
  const mineUsers = new Set(users.map(u => u.id));
  const areaProfiles = profiles.filter(p => mineUsers.has(p.created_by) && p.lifecycle_status === "live");
  const cohort = new Set(users.filter(u => v2DateInScope(u.created_at, scope)).map(u => u.id));
  const livePosts = rows.areaPostings.filter(j => j.lifecycle_status === "live");
  const periodPosts = livePosts.filter(j => v2DateInScope(j.created_at, scope)), cohortProfiles = areaProfiles.filter(p => cohort.has(p.created_by));
  const topJobsOut = { period: topOf(topJobs(periodPosts, cohortProfiles)), open: topOf(topJobs(livePosts, areaProfiles)) };
  const up = instance === "UP";
  const zones = up ? { period: ghaziabadZones(cohortProfiles, periodPosts), open: ghaziabadZones(areaProfiles, livePosts) } : null;
  const tops = (m: Record<string, RoleRow[]>) => Object.fromEntries(Object.entries(m).map(([z, r]) => [z, topOf(r)]));
  const zoneTop = up ? { period: tops(zoneTopJobs(cohortProfiles, periodPosts)), open: tops(zoneTopJobs(areaProfiles, livePosts)) } : null;
  return { ...districtExtras(users, profiles, applies, postings, providers, coordIds, scope), qrs, qrArms, qrFields: qrFieldStats(users, profiles, postings, providers), coordDistricts, trend, readAt, topJobs: topJobsOut, zones, zoneTop, bigLeftOut: rows.bigLeftOut, coverage: rows.coverage };
}

/** `total` and `split` add up Openings for vacancy numbers (SUMS_OPENINGS); `count` is always the number of rows. */
export type NumberRecords = { total: number; count: number; rows: Rec[]; capped: boolean; split: { key: string; label: string; n: number }[] };
const RECORDS_CAP = 5000;
/** The records behind one number, limited to `ids` (coordinator arms, or QR links when `byQr`), split by coordinator or QR. */
export async function loadNumberRecords(instance: string, metric: Metric, scope: { from?: string | null; to?: string | null; source?: string | null }, area: string[] | null | undefined, leave: Leave, ids: string[] | null, byQr: boolean): Promise<NumberRecords> {
  const rows = await scopedRows(instance, area, leave);
  const known = new Set(rows.coordIds);
  const want = ids ? new Set(ids) : null;
  // Same arm rule as districtExtras: a known coordinator, or the unattributed arm.
  const armOf = (orgId: string | null) => { const a = orgId || UNATTRIBUTED; return a === UNATTRIBUTED || known.has(a) ? a : null; };
  // By QR, a link that is not one of the area's links counts under NO_QR, as in the QR rows.
  const links = new Set(rows.raw.links.filter(l => rows.inArea(l.coordinator_org_id)).map(l => l.link_id));
  const keyOf = (r: Rec) => byQr ? (r.qr && links.has(r.qr) ? r.qr : NO_QR) : r.arm;
  const all = recordsFor(metric, { users: rows.users, profiles: rows.raw.profiles, applies: rows.raw.applies, postings: rows.areaPostings, providers: rows.providers }, scope, armOf)
    .filter(r => !want || want.has(keyOf(r)));
  const weight = (r: Rec) => SUMS_OPENINGS.has(metric) ? Number(r.cells.Openings) || 0 : 1;
  const split = new Map<string, number>();
  for (const r of all) split.set(keyOf(r), (split.get(keyOf(r)) ?? 0) + weight(r));
  return {
    total: all.reduce((t, r) => t + weight(r), 0), count: all.length,
    rows: all.slice(0, RECORDS_CAP), capped: all.length > RECORDS_CAP,
    split: [...split].map(([key, n]) => ({ key, label: key, n })).sort((a, b) => b.n - a.n),
  };
}
/** Coordinator arms of one organisation, for an owner login's extras area. */
export async function ownerArms(instance: string, orgId: string): Promise<string[]> {
  const raw = await loadRaw(instance);
  if (raw.arms.error) throw new Error("Couldn't load district hierarchy");
  // Same resolution as the owner's rollup: an owner may be registered by organisation id or by one of its arm ids.
  return resolveAggregator(rollupFromCounts((raw.arms.data ?? []) as ArmCounts[]), orgId).flatMap(o => o.coordinators.map(c => c.id));
}
