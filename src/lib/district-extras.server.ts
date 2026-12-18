import { blueDotsClient } from "./blue-dots-auth.server";
import { readAll } from "./bluedots-v2.server";
import { loadCoordinatorQrs } from "./scoped-seekers.server";
import { districtExtras, isGzbPlace, NO_QR, qrFieldStats, type DistrictExtras, type DistrictQr, type QrFields, type ExtrasApply, type ExtrasPosting, type ExtrasProfile, type ExtrasProvider, type ExtrasUser } from "./district-extras.model";

// shortcut: QR names are cached per district for 10 minutes, so a QR created meanwhile shows its raw title until then.
const QR_TTL = 10 * 60_000;
const qrCache = new Map<string, { at: number; titles: Map<string, string>; gzbCoords: Set<string> }>();
/** QR names come from the same RPC as the QR dialog; a coordinator whose RPC fails keeps the raw column as a fallback. */
async function qrNames(instance: string, qrCoords: string[]) {
  const hit = qrCache.get(instance);
  if (hit && Date.now() - hit.at < QR_TTL) return hit;
  const titles = new Map<string, string>(), gzbCoords = new Set<string>();
  let next = 0, failed = false;
  await Promise.all(Array.from({ length: Math.min(5, qrCoords.length) }, async () => {
    while (next < qrCoords.length) {
      const c = qrCoords[next++];
      try { for (const q of await loadCoordinatorQrs(instance, c)) { titles.set(q.linkId, q.title); if (isGzbPlace(q.location)) gzbCoords.add(c); } }
      catch (error) { failed = true; console.error("Couldn't load QR names", { instance, coordinatorId: c, error }); }
    }
  }));
  const out = { at: Date.now(), titles, gzbCoords };
  // A partial read is not cached, so the next load retries the coordinators that failed.
  if (!failed) qrCache.set(instance, out);
  return out;
}

// The from/to/source/qr scope is applied in memory, so every filter change and every parallel call
// (Results asks twice per instance) reads the same tables. Share one read per instance for 2 minutes.
const RAW_TTL_MS = 2 * 60_000;
const rawCache = new Map<string, { at: number; p: ReturnType<typeof readRaw> }>();
function loadRaw(instance: string) {
  const hit = rawCache.get(instance);
  if (hit && Date.now() - hit.at < RAW_TTL_MS) return hit.p;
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
  const armsP = db.rpc("get_bluedot_rollup", { p_instance: instance });
  const [users, profiles, applies, providers, postings, links, arms] = await Promise.all([usersP, profilesP, appliesP, providersP, postingsP, linksP, armsP]);
  if (arms.error) throw new Error("Couldn't load district hierarchy");
  return { users, profiles, applies, providers, postings, links, arms };
}

export async function loadDistrictExtras(instance: string, scope: { from?: string | null; to?: string | null; source?: string | null; qr?: string | null }): Promise<DistrictExtras & { qrs: DistrictQr[]; qrArms: DistrictExtras["arms"]; qrFields: Record<string, QrFields>; gzbCoords: string[] }> {
  const { users, profiles, applies, providers, postings, links, arms } = await loadRaw(instance);
  if (arms.error) throw new Error("Couldn't load district hierarchy");
  const coordIds = ((arms.data ?? []) as { coordinator_org_id: string }[]).map(a => a.coordinator_org_id);
  // Ghaziabad coordinators: a QR code whose district field says Ghaziabad; QR location (from the RPC below) is the fallback.
  const gzb = new Set<string>(links.filter(l => l.coordinator_org_id && isGzbPlace(l.district)).map(l => l.coordinator_org_id as string));
  const { titles, gzbCoords } = await qrNames(instance, [...new Set(links.map(l => l.coordinator_org_id).filter((c): c is string => !!c))]);
  for (const c of gzbCoords) gzb.add(c);
  const qrs = links.map(l => ({ id: l.link_id, title: titles.get(l.link_id) ?? ((l.title ?? l.name ?? "").trim() || "Untitled QR"), coordinatorId: l.coordinator_org_id }));
  const qrArms = districtExtras(users, profiles, applies, postings, providers, [...qrs.map(q => q.id), NO_QR], scope, undefined, "qr").arms;
  return { ...districtExtras(users, profiles, applies, postings, providers, coordIds, scope), qrs, qrArms, qrFields: qrFieldStats(users, profiles, postings, providers), gzbCoords: [...gzb] };
}