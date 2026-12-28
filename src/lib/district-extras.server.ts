import { blueDotsClient } from "./blue-dots-auth.server";
import { rpcRollupRows } from "./rollup.server";
import { rollupFromCounts, resolveAggregator, type ArmCounts } from "./rollup.model";
import { readAll } from "./bluedots-v2.server";
import { loadCoordinatorQrs } from "./scoped-seekers.server";
import { coordinatorDistricts, districtExtras, isJfcAreaPlace, upDistrictOf, NO_QR, qrFieldStats, type DistrictExtras, type DistrictQr, type QrFields, type ExtrasApply, type ExtrasPosting, type ExtrasProfile, type ExtrasProvider, type ExtrasUser } from "./district-extras.model";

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
const rawCache = new Map<string, { at: number; p: ReturnType<typeof readRaw> }>();
// fresh: the page's Refresh button skips the shared read and replaces it.
function loadRaw(instance: string, fresh = false) {
  const hit = rawCache.get(instance);
  // fresh still reuses a read under 15 s old, so repeated Refresh clicks cannot hammer the tables.
  if (hit && Date.now() - hit.at < (fresh ? 15_000 : RAW_TTL_MS)) return hit.p;
  const p = readRaw(instance);
  rawCache.set(instance, { at: Date.now(), p });
  // A failed read is not kept, so the next load tries again.
  p.catch(() => { if (rawCache.get(instance)?.p === p) rawCache.delete(instance); });
  return p;
}

async function readRaw(instance: string) {
  const db = blueDotsClient(instance);
  const usersP = readAll<ExtrasUser>("id", (lastKey, size) => {
    let q = db.from("bluedot_users").select("id,created_at,onboarded_by_org_id,onboarded_via,onboarded_source_id").eq("instance", instance).contains("domains", ["seeker"]);
    if (lastKey) q = q.gt("id", lastKey);
    return q.order("id").limit(size);
  }, 1000, 1000);
  const profilesP = readAll<ExtrasProfile & { item_id: string }>("item_id", (lastKey, size) => {
    let q = db.from("bluedot_seeker_profiles").select("item_id,created_by,lifecycle_status,role_wanted_raw,age_masked,education_category,work_experience,is_default_geo").eq("instance", instance);
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(size);
  }, 1000, 1000);
  const appliesP = readAll<ExtrasApply & { action_id: string }>("action_id", (lastKey, size) => {
    let q = db.from("bluedot_item_actions").select("action_id,source_item_owner,created_at").eq("instance", instance).eq("action_type", "apply");
    if (lastKey) q = q.gt("action_id", lastKey);
    return q.order("action_id").limit(size);
  }, 1000, 1000);
  const providersP = readAll<ExtrasProvider>("id", (lastKey, size) => {
    let q = db.from("bluedot_users").select("id,created_at,onboarded_by_org_id,onboarded_source_id").eq("instance", instance).contains("domains", ["provider"]);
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
  const armsP = rpcRollupRows(db, { p_instance: instance });
  const [users, profiles, applies, providers, postings, links, arms] = await Promise.all([usersP, profilesP, appliesP, providersP, postingsP, linksP, armsP]);
  if (arms.error) throw new Error("Couldn't load district hierarchy");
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

export async function loadDistrictExtras(instance: string, scope: { from?: string | null; to?: string | null; source?: string | null; qr?: string | null }, area?: string[] | null, fresh = false): Promise<DistrictExtras & { qrs: DistrictQr[]; qrArms: DistrictExtras["arms"]; qrFields: Record<string, QrFields>; coordDistricts: Record<string, string> }> {
  const raw = await loadRaw(instance, fresh);
  if (raw.arms.error) throw new Error("Couldn't load district hierarchy");
  // An area-limited login (JFC in UP) counts only people, employers and QR codes of its own coordinators.
  const allowed = area ? new Set(area) : null;
  const inArea = (id: string | null | undefined) => !allowed || (!!id && allowed.has(id));
  const { profiles, applies, postings } = raw;
  const users = raw.users.filter(u => inArea(u.onboarded_by_org_id));
  const providers = raw.providers.filter(p => inArea(p.onboarded_by_org_id));
  const links = raw.links.filter(l => inArea(l.coordinator_org_id));
  const coordIds = ((raw.arms.data ?? []) as { coordinator_org_id: string }[]).map(a => a.coordinator_org_id).filter(inArea);
  // Always the full district list: qrNames caches one result per instance for every login.
  const { titles, locDistrict } = await qrNames(instance, [...new Set(raw.links.map(l => l.coordinator_org_id).filter((c): c is string => !!c))]);
  // District per coordinator from its QR links' district field, QR location as the fallback; the page falls back to names.
  const coordDistricts = coordinatorDistricts(links, new Map([...locDistrict].filter(([c]) => inArea(c))));
  const qrs = links.map(l => ({ id: l.link_id, title: titles.get(l.link_id) ?? ((l.title ?? l.name ?? "").trim() || "Untitled QR"), coordinatorId: l.coordinator_org_id }));
  const qrArms = districtExtras(users, profiles, applies, postings, providers, [...qrs.map(q => q.id), NO_QR], scope, undefined, "qr").arms;
  return { ...districtExtras(users, profiles, applies, postings, providers, coordIds, scope), qrs, qrArms, qrFields: qrFieldStats(users, profiles, postings, providers), coordDistricts };
}
/** District per coordinator of one organisation (owner page). Only that organisation's coordinators and district names leave the server. */
export async function ownerCoordDistricts(instance: string, orgId: string): Promise<Record<string, string>> {
  const raw = await loadRaw(instance);
  if (raw.arms.error) throw new Error("Couldn't load district hierarchy");
  // Same resolution as the owner's rollup: an owner may be registered by organisation id or by one of its arm ids.
  const mine = new Set(resolveAggregator(rollupFromCounts((raw.arms.data ?? []) as ArmCounts[]), orgId).flatMap(o => o.coordinators.map(c => c.id)));
  const { locDistrict } = await qrNames(instance, [...new Set(raw.links.map(l => l.coordinator_org_id).filter((c): c is string => !!c))]);
  return coordinatorDistricts(raw.links.filter(l => !!l.coordinator_org_id && mine.has(l.coordinator_org_id)), new Map([...locDistrict].filter(([c]) => mine.has(c))));
}
