// Pilot-only registry reads for My Blue Dots and Supply and demand. Returns aggregates only, never participant rows.
import { blueDotsClient } from "@/lib/blue-dots-auth.server";
import { completenessSets, type SetProfile, type SetUser } from "./registry-model";
import { normRole } from "./registry-supply";

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
// shortcut: same 150-page bound as bluedots-v2.server, fails loudly above ~150,000 rows.
async function readAll<T>(key: keyof T, page: (lastKey: string | null) => Page<T>): Promise<T[]> {
  const out: T[] = [];
  let lastKey: string | null = null;
  for (let i = 0; i < 150; i++) {
    const { data, error } = await page(lastKey);
    if (error) throw new Error(error.message);
    if (!data?.length) return out;
    out.push(...data);
    const next = data[data.length - 1]?.[key];
    if (typeof next !== "string") throw new Error("Blue Dots source returned an invalid paging key");
    lastKey = next;
  }
  throw new Error("Blue Dots source exceeds the bounded read limit");
}

function liveProfiles<T>(instance: string, columns: string) {
  const db = blueDotsClient(instance);
  return readAll<T & { item_id: string }>("item_id", (lastKey) => {
    let q = db.from("bluedot_seeker_profiles").select(`item_id,${columns}`).eq("instance", instance).eq("lifecycle_status", "live");
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(1000) as unknown as Page<T & { item_id: string }>;
  });
}

export async function loadRegistrySets(instance: string) {
  const db = blueDotsClient(instance);
  const [users, profiles] = await Promise.all([
    readAll<SetUser>("id", (lastKey) => {
      let q = db.from("bluedot_users").select("id,created_at,onboarded_by_org_id").eq("instance", instance).contains("domains", ["seeker"]);
      if (lastKey) q = q.gt("id", lastKey);
      return q.order("id").limit(1000) as unknown as Page<SetUser>;
    }),
    liveProfiles<SetProfile>(instance, "created_by,lifecycle_status,role_wanted_raw,age_masked,education_category,work_experience,is_default_geo"),
  ]);
  return { sets: completenessSets(users, profiles), asOf: new Date().toISOString() };
}

/** Live seekers per normalised wanted role; a seeker counts once per role. */
export async function loadSeekerRoles(instance: string) {
  const profiles = await liveProfiles<{ created_by: string; role_wanted_raw: string | null }>(instance, "created_by,role_wanted_raw");
  const seen = new Set<string>();
  const roles: Record<string, number> = {};
  for (const p of profiles) {
    const role = normRole(p.role_wanted_raw);
    const k = `${p.created_by}\u0000${role}`;
    if (seen.has(k)) continue;
    seen.add(k);
    roles[role] = (roles[role] ?? 0) + 1;
  }
  return { roles, liveSeekers: new Set(profiles.map((p) => p.created_by)).size, asOf: new Date().toISOString() };
}
