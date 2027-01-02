import { blueDotsClient } from "./blue-dots-auth.server";
import { rpcRollupRows } from "./rollup.server";
import { rollupFromCounts, resolveAggregator, type ArmCounts } from "./rollup.model";
import { readAll, readAllParts } from "./read-all.server";
import { JOB } from "./market-map.model";
import { jobArea } from "./district-dashboard.model";
import { recordsFor, topJobsBlock, JOB_METRICS, SUMS_OPENINGS, type Metric, type Rec, type RoleRow, type TopGap, type ZoneRow } from "./bluedots-records.model";
import { loadCoordinatorQrs } from "./scoped-seekers.server";
import { v2DateInScope } from "./bluedots-v2.model";
import { coordinatorDistricts, coverageOf, districtExtras, qrArmsByCoord, postsByArea, routeOf, sumArms, isJfcAreaPlace, upDistrictOf, withoutTestAccounts, UNATTRIBUTED, qrStats, type AreaPosts, type Coverage, type DistrictExtras, type DistrictQr, type QrStats, type ExtrasApply, type ExtrasPosting, type ExtrasProfile, type ExtrasProvider, type ExtrasUser } from "./district-extras.model";

// shortcut: QR names are cached per district for 10 minutes, so a QR created meanwhile shows its raw title until then.
const QR_TTL = 10 * 60_000;
const qrCache = new Map<string, { at: number; titles: Map<string, string>; locDistrict: Map<string, string>; areaCoords: Set<string> }>();
const linkCoords = (links: { coordinator_org_id: string | null }[]) => [...new Set(links.map(l => l.coordinator_org_id).filter((c): c is string => !!c))];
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
// (Results asks twice per instance) reads the same tables. Share one read per instance for 10 minutes: every filter
// then answers from the same rows, the page says when they were read, and Refresh reads again.
const RAW_TTL_MS = 10 * 60_000;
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
  rawCache.set(instance, { at: data.at, data });
  return data;
}

async function readRaw(instance: string) {
  const at = Date.now();
  const db = blueDotsClient(instance);
  const usersP = readAllParts<ExtrasUser>("id", (lastKey, size, until) => {
    let q = db.from("bluedot_users").select("id,created_at,onboarded_by_org_id,onboarded_via,onboarded_source_id").eq("instance", instance).contains("domains", ["seeker"]);
    if (lastKey) q = q.gt("id", lastKey);
    if (until) q = q.lte("id", until);
    return q.order("id").limit(size);
  });
  const profilesP = readAllParts<ExtrasProfile & { item_id: string; created_at: string | null; lat: number | null; lng: number | null }>("item_id", (lastKey, size, until) => {
    let q = db.from("bluedot_seeker_profiles").select("item_id,created_by,created_at,lifecycle_status,role_wanted_raw,age_masked,education_category,work_experience,is_default_geo,lat,lng").eq("instance", instance);
    if (lastKey) q = q.gt("item_id", lastKey);
    if (until) q = q.lte("item_id", until);
    return q.order("item_id").limit(size);
  });
  const appliesP = readAllParts<ExtrasApply & { action_id: string }>("action_id", (lastKey, size, until) => {
    let q = db.from("bluedot_item_actions").select("action_id,source_item_owner,created_at").eq("instance", instance).eq("action_type", "apply");
    if (lastKey) q = q.gt("action_id", lastKey);
    if (until) q = q.lte("action_id", until);
    return q.order("action_id").limit(size);
  });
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
  // Coordinators known to the source. The rollup leaves its test organisations out, so an id here but not in the rollup is a test one.
  const knownP = readAll<{ coordinator_org_id: string }>("coordinator_org_id", (lastKey, size) => {
    let q = db.from("bluedot_aggregators").select("coordinator_org_id").eq("instance", instance).not("coordinator_org_id", "is", null);
    if (lastKey) q = q.gt("coordinator_org_id", lastKey);
    return q.order("coordinator_org_id").limit(size);
  }).catch((error) => { console.error("Couldn't load the coordinator list; test accounts are not left out", { instance, error }); return null; });
  const armsP = rpcRollupRows(db, { p_instance: instance });
  // Fills qrCache while the big tables load. Names are read through qrNames() below, which retries what failed here.
  const namesP = linksP.then(links => qrNames(instance, linkCoords(links)));
  const [users, profiles, applies, providers, rawPostings, links, arms, jobInfo, known] = await Promise.all([usersP, profilesP, appliesP, providersP, postingsP, linksP, armsP, jobInfoP, knownP, namesP]);
  if (arms.error) throw new Error("Couldn't load district hierarchy");
  const info = new Map(jobInfo.map(j => [j.item_id, j] as const));
  const postings = rawPostings.map(j => { const i = info.get(j.item_id); return { ...j, role: i?.role ?? null, employer: i?.employer ?? null, lat: i?.lat ?? null, lng: i?.lng ?? null }; });
  const armIds = ((arms.data ?? []) as { coordinator_org_id: string }[]).map(a => a.coordinator_org_id);
  return { ...withoutTestAccounts({ users, profiles, applies, providers, postings }, (known ?? []).map(k => k.coordinator_org_id), armIds), links, arms, at, testsLeftOut: known !== null };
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
  const { areaCoords } = await qrNames(instance, linkCoords(links));
  for (const c of areaCoords) out.add(c);
  return out;
}

export type LoadedExtras = Pick<DistrictExtras, "arms"> & { /** The same counts for the period before, from the same read; null when the page compares nothing. */ prev: DistrictExtras["arms"] | null; qrs: DistrictQr[]; /** Counts by coordinator, then QR link, or how they joined when it was not by a listed QR (`routeOf`). */ qrArms: Record<string, DistrictExtras["arms"]>; qrStats: Record<string, QrStats>; coordDistricts: Record<string, string>; readAt: number;
  /** Top roles: posts and profiles of the period. */ topJobs: RoleRow[]; /** What Top jobs leaves out. */ topGap: TopGap;
  /** Ghaziabad by zone (UP only), for the period. */ zones: ZoneRow[] | null;
  /** Top roles per Ghaziabad zone (UP only), for the zone chips in Top jobs. */ zoneTop: Record<string, RoleRow[]> | null;
  /** Full-district logins only: what no number could place (null for area-limited logins). */ coverage: Coverage | null;
  /** Job counts by the post's own area, coordinator and QR row (`postsByArea`), for the Jobs side of a picked district. */ areaPosts: AreaPosts };
const statsCache = new WeakMap<object, Map<string, Record<string, QrStats>>>();
/** The raw rows of one login's area: the single input of every number on the page. */
async function scopedRows(instance: string, area: string[] | null | undefined, fresh = false) {
  const raw = await loadRaw(instance, fresh);
  if (raw.arms.error) throw new Error("Couldn't load district hierarchy");
  const allowed = area ? new Set(area) : null;
  const inArea = (id: string | null | undefined) => !allowed || (!!id && allowed.has(id));
  const allArms = new Set(((raw.arms.data ?? []) as { coordinator_org_id: string }[]).map(a => a.coordinator_org_id));
  // Full view: a sign-up naming a coordinator id missing from the hierarchy counts under "No coordinator on record"
  // instead of nowhere. Area-limited logins never see it (their inArea check drops it).
  const listed = <T extends { onboarded_by_org_id: string | null }>(r: T): T => !allowed && r.onboarded_by_org_id && !allArms.has(r.onboarded_by_org_id) ? { ...r, onboarded_by_org_id: null } : r;
  const users = raw.users.filter(u => inArea(u.onboarded_by_org_id)).map(listed);
  const providers = raw.providers.filter(p => inArea(p.onboarded_by_org_id)).map(listed);
  const mine = new Set(providers.map(p => p.id));
  const coordIds = [...allArms].filter(inArea);
  const coverage: Coverage | null = allowed ? null : { ...coverageOf(raw.users, raw.providers, raw.postings, raw.profiles, allArms), testsLeftOut: raw.testsLeftOut };
  return { raw, users, providers, postings: raw.postings, areaPostings: raw.postings.filter(j => mine.has(j.created_by)), coordIds, inArea, coverage };
}
/** Top jobs for a narrower area than the login's (a picked district, organisation or coordinator); `area` is already narrowed. */
/** Top jobs for a narrower area than the login's (a picked district, organisation or coordinator); `area` is already narrowed.
 *  `jobs`: in a picked district the vacancies are the jobs placed there (`jobArea`) from the login's whole area, kept to
 *  `jobs.ids` (coordinator arms) when an organisation or coordinator is picked; job seekers stay those of `area`. */
export async function loadTopJobs(instance: string, scope: { from?: string | null; to?: string | null; source?: string | null }, area: string[] | null | undefined, fresh = false, jobs: { place: string; ids: string[] | null; area: string[] | null | undefined } | null = null) {
  const rows = await scopedRows(instance, area, fresh);
  if (rows.raw.arms.error) throw new Error("Couldn't load district hierarchy");
  return topJobsBlock(rows.users, rows.raw.profiles, jobs ? await placedPostings(instance, jobs.place, jobs.area, jobs.ids) : rows.areaPostings, scope, instance === "UP");
}
/** Posts of the login's area placed in `place` by their own point, optionally only those of MSMEs brought in by `ids`. */
async function placedPostings(instance: string, place: string, area: string[] | null | undefined, ids: string[] | null) {
  const rows = await scopedRows(instance, area);
  const want = ids ? new Set(ids) : null;
  const armOfMsme = new Map(rows.providers.map(p => [p.id, p.onboarded_by_org_id || UNATTRIBUTED]));
  return rows.areaPostings.filter(j => jobArea(j) === place && (!want || want.has(armOfMsme.get(j.created_by) ?? "")));
}
export async function loadDistrictExtras(instance: string, scope: { from?: string | null; to?: string | null; source?: string | null; qr?: string | null }, area?: string[] | null, fresh = false, before: { from: string; to: string } | null = null): Promise<LoadedExtras> {
  const rows = await scopedRows(instance, area, fresh);
  const raw = rows.raw;
  // When the shared table read started: the page's "Read HH:MM" time.
  const readAt = raw.at;
  if (raw.arms.error) throw new Error("Couldn't load district hierarchy");
  // An area-limited login (JFC in UP) counts only people, employers and QR codes of its own coordinators.
  const { profiles, applies } = raw;
  const { users, providers, postings, coordIds, inArea } = rows;
  const links = raw.links.filter(l => inArea(l.coordinator_org_id));
  // Always the full district list: qrNames caches one result per instance for every login.
  const { titles, locDistrict } = await qrNames(instance, linkCoords(raw.links));
  // District per coordinator from its QR links' district field, QR location as the fallback; the page falls back to names.
  const coordDistricts = coordinatorDistricts(links, new Map([...locDistrict].filter(([c]) => inArea(c))));
  const qrs = links.map(l => ({ id: l.link_id, title: titles.get(l.link_id) ?? ((l.title ?? l.name ?? "").trim() || "Untitled QR"), coordinatorId: l.coordinator_org_id }));
  const qrArms = qrArmsByCoord(users, profiles, applies, postings, providers, coordIds, qrs.map(q => q.id), scope);
  // Top jobs and zones read the same people and posts as the cards: this area.
  const top = topJobsBlock(users, profiles, rows.areaPostings, scope, instance === "UP");
  // Everyone of a coordinator is in exactly one of its QR or no-QR rows, so its counts are their sum.
  const arms = Object.fromEntries([...coordIds, UNATTRIBUTED].map(id => [id, sumArms(Object.values(qrArms[id] ?? {}))]));
  const prev = before ? districtExtras(users, profiles, applies, postings, providers, coordIds, { ...scope, ...before }).arms : null;
  // All-time figures of the QR dialog: the same for every filter, so worked out once per read and area.
  const memo = statsCache.get(raw) ?? new Map<string, Record<string, QrStats>>();
  statsCache.set(raw, memo);
  const areaKey = area ? [...area].sort().join() : "all";
  const stats = memo.get(areaKey) ?? qrStats(users, profiles, applies, postings, providers, coordIds, qrs.map(q => q.id));
  memo.set(areaKey, stats);
  const areaPosts = instance === "UP" ? postsByArea(postings, providers, coordIds, qrs.map(q => q.id), scope, jobArea) : {};
  return { arms, prev, qrs, qrArms, qrStats: stats, coordDistricts, readAt, ...top, coverage: rows.coverage, areaPosts };
}

/** `total` and `split` add up Vacancies for vacancy numbers (SUMS_OPENINGS); `count` is always the number of rows. */
export type NumberRecords = { total: number; count: number; rows: Rec[]; capped: boolean; /** What `split` is by: coordinator, or QR code and how they joined. */ by: "coord" | "qr"; split: { key: string; label: string; n: number }[] };
const RECORDS_CAP = 5000;
/** The records behind one number, limited to `ids` (coordinator arms, or QR links when `byQr`), split by coordinator or QR.
 *  One coordinator has nothing to split by, so its records split by QR code and how they joined.
 *  `within` keeps only these coordinators' records: a QR row inside a picked coordinator or district. */
export async function loadNumberRecords(instance: string, metric: Metric, scope: { from?: string | null; to?: string | null; source?: string | null }, area: string[] | null | undefined, ids: string[] | null, byQr: boolean, within: string[] | null = null, place: string | null = null): Promise<NumberRecords> {
  const rows = await scopedRows(instance, area);
  const known = new Set(rows.coordIds);
  const want = ids ? new Set(ids) : null;
  const inside = within ? new Set(within) : null;
  // Same arm rule as districtExtras: a known coordinator, or the unattributed arm.
  const armOf = (orgId: string | null) => { const a = orgId || UNATTRIBUTED; return a === UNATTRIBUTED || known.has(a) ? a : null; };
  // The same rule as the QR rows: a link of this area, else how they joined.
  const links = new Set(rows.raw.links.filter(l => rows.inArea(l.coordinator_org_id)).map(l => l.link_id));
  const routeKey = (r: Rec) => routeOf({ onboarded_source_id: r.qr, onboarded_via: r.via }, links), keyOf = byQr ? routeKey : (r: Rec) => r.arm;
  const all = recordsFor(metric, { users: rows.users, profiles: rows.raw.profiles, applies: rows.raw.applies, postings: place && JOB_METRICS.has(metric) ? rows.areaPostings.filter(j => jobArea(j) === place) : rows.areaPostings, providers: rows.providers }, scope, armOf)
    .filter(r => (!want || want.has(keyOf(r))) && (!inside || inside.has(r.arm)));
  const weight = (r: Rec) => SUMS_OPENINGS.has(metric) ? Number(r.cells.Vacancies) || 0 : 1;
  const byRoute = byQr || new Set(all.map(r => r.arm)).size === 1, splitKey = byRoute ? routeKey : keyOf;
  const split = new Map<string, number>();
  for (const r of all) split.set(splitKey(r), (split.get(splitKey(r)) ?? 0) + weight(r));
  return {
    total: all.reduce((t, r) => t + weight(r), 0), count: all.length,
    rows: all.slice(0, RECORDS_CAP), capped: all.length > RECORDS_CAP, by: byRoute ? "qr" : "coord",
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
