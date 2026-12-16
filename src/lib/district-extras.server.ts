import { blueDotsClient } from "./blue-dots-auth.server";
import { readAll } from "./bluedots-v2.server";
import { loadCoordinatorQrs } from "./scoped-seekers.server";
import { districtExtras, isGzbPlace, NO_QR, qrFieldStats, type DistrictExtras, type DistrictQr, type QrFields, type ExtrasApply, type ExtrasPosting, type ExtrasProfile, type ExtrasProvider, type ExtrasUser } from "./district-extras.model";

export async function loadDistrictExtras(instance: string, scope: { from?: string | null; to?: string | null; source?: string | null; qr?: string | null }): Promise<DistrictExtras & { qrs: DistrictQr[]; qrArms: DistrictExtras["arms"]; qrFields: Record<string, QrFields>; gzbCoords: string[] }> {
  const db = blueDotsClient(instance);
  const usersP = readAll<ExtrasUser>("id", (lastKey, size) => {
    let q = db.from("bluedot_users").select("id,created_at,onboarded_by_org_id,onboarded_via,onboarded_source_id").eq("instance", instance).contains("domains", ["seeker"]);
    if (lastKey) q = q.gt("id", lastKey);
    return q.order("id").limit(size);
  });
  const profilesP = readAll<ExtrasProfile & { item_id: string }>("item_id", (lastKey, size) => {
    let q = db.from("bluedot_seeker_profiles").select("item_id,created_by,lifecycle_status,role_wanted_raw,age_masked,education_category,work_experience,is_default_geo").eq("instance", instance);
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(size);
  });
  const appliesP = readAll<ExtrasApply & { action_id: string }>("action_id", (lastKey, size) => {
    let q = db.from("bluedot_item_actions").select("action_id,source_item_owner,created_at").eq("instance", instance).eq("action_type", "apply");
    if (lastKey) q = q.gt("action_id", lastKey);
    return q.order("action_id").limit(size);
  });
  const providersP = readAll<ExtrasProvider>("id", (lastKey, size) => {
    let q = db.from("bluedot_users").select("id,created_at,onboarded_by_org_id,onboarded_source_id").eq("instance", instance).contains("domains", ["provider"]);
    if (lastKey) q = q.gt("id", lastKey);
    return q.order("id").limit(size);
  });
  const postingsP = readAll<ExtrasPosting & { item_id: string }>("item_id", (lastKey, size) => {
    let q = db.from("bluedot_job_postings").select("item_id,created_by,created_at,lifecycle_status,positions,is_default_geo,salary_min,salary_max").eq("instance", instance);
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(size);
  });
  // select("*"): the title column name is only known from the QR RPC output, so map it here.
  const linksP = readAll<{ link_id: string; coordinator_org_id: string | null; title?: string | null; name?: string | null; district?: string | null }>("link_id", (lastKey, size) => {
    let q = db.from("bluedot_registration_links").select("*").eq("instance", instance);
    if (lastKey) q = q.gt("link_id", lastKey);
    return q.order("link_id").limit(size);
  });
  const armsP = db.rpc("get_bluedot_rollup", { p_instance: instance });
  const [users, profiles, applies, providers, postings, links, arms] = await Promise.all([usersP, profilesP, appliesP, providersP, postingsP, linksP, armsP]);
  if (arms.error) throw new Error("Couldn't load district hierarchy");
  const coordIds = ((arms.data ?? []) as { coordinator_org_id: string }[]).map(a => a.coordinator_org_id);
  // QR names come from the same RPC as the QR dialog; a coordinator whose RPC fails keeps the raw column as a fallback.
  const titles = new Map<string, string>();
  // Ghaziabad coordinators: a QR code whose district field says Ghaziabad; QR location (from the RPC below) is the fallback.
  const gzb = new Set<string>(links.filter(l => l.coordinator_org_id && isGzbPlace(l.district)).map(l => l.coordinator_org_id as string));
  const qrCoords = [...new Set(links.map(l => l.coordinator_org_id).filter((c): c is string => !!c))];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(5, qrCoords.length) }, async () => {
    while (next < qrCoords.length) {
      const c = qrCoords[next++];
      try { for (const q of await loadCoordinatorQrs(instance, c)) { titles.set(q.linkId, q.title); if (isGzbPlace(q.location)) gzb.add(c); } }
      catch (error) { console.error("Couldn't load QR names", { instance, coordinatorId: c, error }); }
    }
  }));
  const qrs = links.map(l => ({ id: l.link_id, title: titles.get(l.link_id) ?? ((l.title ?? l.name ?? "").trim() || "Untitled QR"), coordinatorId: l.coordinator_org_id }));
  const qrArms = districtExtras(users, profiles, applies, postings, providers, [...qrs.map(q => q.id), NO_QR], scope, undefined, "qr").arms;
  return { ...districtExtras(users, profiles, applies, postings, providers, coordIds, scope), qrs, qrArms, qrFields: qrFieldStats(users, profiles, postings, providers), gzbCoords: [...gzb] };
}