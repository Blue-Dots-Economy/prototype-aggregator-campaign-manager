import { blueDotsClient } from "./blue-dots-auth.server";
import { readAll } from "./bluedots-v2.server";
import { districtExtras, type DistrictExtras, type ExtrasPosting, type ExtrasProfile, type ExtrasProvider, type ExtrasUser } from "./district-extras.model";

export async function loadDistrictExtras(instance: string, scope: { from?: string | null; to?: string | null; source?: string | null }): Promise<DistrictExtras> {
  const db = blueDotsClient(instance);
  const usersP = readAll<ExtrasUser>("id", (lastKey, size) => {
    let q = db.from("bluedot_users").select("id,created_at,onboarded_by_org_id,onboarded_via").eq("instance", instance).contains("domains", ["seeker"]);
    if (lastKey) q = q.gt("id", lastKey);
    return q.order("id").limit(size);
  });
  const profilesP = readAll<ExtrasProfile & { item_id: string }>("item_id", (lastKey, size) => {
    let q = db.from("bluedot_seeker_profiles").select("item_id,created_by,lifecycle_status,is_default_geo").eq("instance", instance);
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(size);
  });
  const providersP = readAll<ExtrasProvider>("id", (lastKey, size) => {
    let q = db.from("bluedot_users").select("id,created_at,onboarded_by_org_id").eq("instance", instance).contains("domains", ["provider"]);
    if (lastKey) q = q.gt("id", lastKey);
    return q.order("id").limit(size);
  });
  const postingsP = readAll<ExtrasPosting & { item_id: string }>("item_id", (lastKey, size) => {
    let q = db.from("bluedot_job_postings").select("item_id,created_by,created_at,lifecycle_status,positions").eq("instance", instance);
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(size);
  });
  const armsP = db.rpc("get_bluedot_rollup", { p_instance: instance });
  const [users, profiles, providers, postings, arms] = await Promise.all([usersP, profilesP, providersP, postingsP, armsP]);
  if (arms.error) throw new Error("Couldn't load district hierarchy");
  const coordIds = ((arms.data ?? []) as { coordinator_org_id: string }[]).map(a => a.coordinator_org_id);
  return districtExtras(users, profiles, postings, providers, coordIds, scope);
}