// My Blue Dots V2 pilot: additive, read-only district extras. Never returns participant rows.
import { jwtVerify } from "jose";
import { getCookie } from "@tanstack/react-start/server";
import { blueDotsClient, blueDotsScope } from "./blue-dots-auth.server";
import { loadCoordinatorQrs, type QrRow } from "./scoped-seekers.server";
import { isBlueDotsV2Pilot } from "@/auth/permissions";
import { maskCoordinatorName } from "./mask-name";

import { aggregateV2Seekers, v2DateInScope, type V2User, type V2Profile, type V2Apply, type V2Modes } from "./bluedots-v2.model";
export type { V2Fields } from "./bluedots-v2.model";
import type { V2Fields } from "./bluedots-v2.model";
export type V2QrExtra = { live: number; draft: number; fieldsAll: V2Fields; fieldsLive: V2Fields };
export type V2Qr = QrRow & { coordinatorId: string; createdAt: string | null; extra: V2QrExtra };
export type V2CoordJobs = { postings: number; listings: number; openings: number; salary: number; location: number; description: number | null };
export type V2District = {
  seekers: { totals: V2Modes; byCoord: Record<string, V2Modes> };
  names: Record<string, string | null>;
  jobs: { listings: number; openings: number; byCoord: Record<string, V2CoordJobs> };
  qrs: V2Qr[];
  qrsCapped: boolean;
  qrsFailed: boolean;
};

/** Same signed credential + registry scope as every Blue Dots read, plus the pilot allow-list. */
export async function requireV2Pilot(instance: string) {
  const scoped = await blueDotsScope({ instance });
  if (scoped.aggregatorId || scoped.coordinatorId) throw new Error("Unauthorized");
  const secret = process.env.BD_SESSION_SECRET;
  const token = getCookie("bd_session");
  if (!secret || !token) throw new Error("Unauthorized");
  const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
  if (typeof payload.email !== "string" || !isBlueDotsV2Pilot(payload.email)) throw new Error("Unauthorized");
  return scoped.instance;
}

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
/** Bounded keyset paging: steps from the last row returned, so concurrent inserts cannot shift pages. */
export async function readAll<T>(key: keyof T, page: (lastKey: string | null, size: number) => Page<T>, size = 1000, maxPages = 150): Promise<T[]> {
  const out: T[] = [];
  let lastKey: string | null = null;
  for (let i = 0; i < maxPages; i++) {
    const { data, error } = await page(lastKey, size);
    if (error) throw new Error(error.message);
    if (!data?.length) return out;
    out.push(...data);
    const nextKey = data[data.length - 1]?.[key];
    if (typeof nextKey !== "string") throw new Error("Pilot source returned an invalid paging key");
    lastKey = nextKey;
  }
  throw new Error("Pilot source exceeds the bounded read limit");
}
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const emptyFields = (): V2Fields => ({ total: 0, role: 0, location: 0, experience: 0, age: 0, education: 0 });
type Profile = { created_by: string; lifecycle_status: string | null; role_wanted_raw: string | null; age_masked: string | null; education_category: string | null; work_experience: string | null; is_default_geo: boolean | null };
function addProfile(f: V2Fields, p: Profile) {
  const role = (p.role_wanted_raw ?? "").trim();
  f.total++;
  if (role && role.toLowerCase() !== "any") f.role++;
  if (p.is_default_geo === false) f.location++;
  if ((p.work_experience ?? "").trim()) f.experience++;
  if ((p.age_masked ?? "").trim()) f.age++;
  if ((p.education_category ?? "").trim()) f.education++;
}

export async function loadV2District(instance: string, scope: { from?: string | null; to?: string | null; source?: string | null } = {}): Promise<V2District> {
  const db = blueDotsClient(instance);
  const seekersP = readAll<V2User>("id", (lastKey, size) => {
    let q = db.from("bluedot_users").select("id,created_at,domains,onboarded_by_org_id,onboarded_via").eq("instance", instance).contains("domains", ["seeker"]);
    if (lastKey) q = q.gt("id", lastKey);
    return q.order("id").limit(size);
  });
  const profilesP = readAll<V2Profile>("item_id", (lastKey, size) => {
    let q = db.from("bluedot_seeker_profiles").select("item_id,created_by,created_at,lifecycle_status,role_wanted_raw,age_masked,education_category,work_experience,is_default_geo").eq("instance", instance);
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(size);
  });
  const appliesP = readAll<V2Apply & { action_id: string }>("action_id", (lastKey, size) => {
    let q = db.from("bluedot_item_actions").select("action_id,source_item_owner,created_at").eq("instance", instance).eq("action_type", "apply");
    if (lastKey) q = q.gt("action_id", lastKey);
    return q.order("action_id").limit(size);
  });
  const armsP = db.rpc("get_bluedot_rollup", { p_instance: instance });
  const namesP = readAll<{ coordinator_org_id: string; coordinator_name_masked: string | null }>("coordinator_org_id", (lastKey, size) => {
    let q = db.from("bluedot_aggregators").select("coordinator_org_id,coordinator_name_masked").eq("instance", instance).not("coordinator_org_id", "is", null);
    if (lastKey) q = q.gt("coordinator_org_id", lastKey);
    return q.order("coordinator_org_id").limit(size);
  });
  const providersP = readAll<{ id: string; onboarded_by_org_id: string | null }>("id", (lastKey, size) => {
    let q = db.from("bluedot_users").select("id,onboarded_by_org_id").eq("instance", instance).contains("domains", ["provider"]);
    if (lastKey) q = q.gt("id", lastKey);
    return q.order("id").limit(size);
  });
  const postingsP = readAll<{ item_id: string; created_by: string; created_at: string | null; lifecycle_status: string | null; positions: number | null; salary_min: number | null; salary_max: number | null; is_default_geo: boolean | null }>("item_id", (lastKey, size) => {
    let q = db.from("bluedot_job_postings").select("item_id,created_by,created_at,lifecycle_status,positions,salary_min,salary_max,is_default_geo").eq("instance", instance);
    if (lastKey) q = q.gt("item_id", lastKey);
    return q.order("item_id").limit(size);
  });
  const linksP = readAll<{ link_id: string; coordinator_org_id: string | null; created_at: string | null }>("link_id", (lastKey, size) => {
    let q = db.from("bluedot_registration_links").select("link_id,coordinator_org_id,created_at").eq("instance", instance);
    if (lastKey) q = q.gt("link_id", lastKey);
    return q.order("link_id").limit(size);
  });

  const [nameRows, providers, postings, links, seekerUsers, profiles, applies, arms] = await Promise.all([namesP, providersP, postingsP, linksP, seekersP, profilesP, appliesP, armsP]);
  if (arms.error) throw new Error("Couldn't load pilot hierarchy");
  const coordIdsInScope = ((arms.data ?? []) as { coordinator_org_id: string }[]).map(a => a.coordinator_org_id);
  if (coordIdsInScope.length > 1000) throw new Error("Pilot hierarchy exceeds aggregate limit");
  const seekers = aggregateV2Seekers(seekerUsers, profiles, applies, coordIdsInScope, scope);
  const names: Record<string, string | null> = {};
  for (const r of nameRows) if (r.coordinator_org_id) names[r.coordinator_org_id] = maskCoordinatorName(r.coordinator_name_masked);

  const coordOf = new Map(providers.map(p => [p.id, p.onboarded_by_org_id ?? ""]));
  const inScope = new Set(coordIdsInScope);
  const byCoord: Record<string, V2CoordJobs> = {};
  let listings = 0, openings = 0;
  for (const p of postings) {
    const c = coordOf.get(p.created_by);
    if (!c || !inScope.has(c)) continue;
    if (!v2DateInScope(p.created_at, scope)) continue;
    const live = p.lifecycle_status === "live";
    const eligible = live || p.lifecycle_status === "draft";
    if (live) { listings++; openings += Number(p.positions ?? 0); }
    const j = (byCoord[c] ??= { postings: 0, listings: 0, openings: 0, salary: 0, location: 0, description: null });
    if (live) { j.listings++; j.openings += Number(p.positions ?? 0); }
    if (!eligible) continue;
    j.postings++;
    if (p.salary_min !== null || p.salary_max !== null) j.salary++;
    if (p.is_default_geo === false) j.location++;
  }

  // Per-QR extras: users who registered through each link, then their seeker profiles.
  const linkIds = links.map(l => l.link_id);
  const linkChunks = chunks(linkIds, 40);
  const usersByChunk: Awaited<ReturnType<typeof readAll<{ id: string; onboarded_source_id: string; domains: string[] | null }>>>[] = Array.from({ length: linkChunks.length }, () => []);
  let nextChunk = 0;
  await Promise.all(Array.from({ length: Math.min(5, linkChunks.length) }, async () => {
    while (nextChunk < linkChunks.length) {
      const index = nextChunk++;
      const ids = linkChunks[index];
      if (!ids) continue;
      usersByChunk[index] = await readAll<{ id: string; onboarded_source_id: string; domains: string[] | null }>("id", (lastKey, size) => {
        let q = db.from("bluedot_users").select("id,onboarded_source_id,domains").eq("instance", instance).in("onboarded_source_id", ids);
        if (lastKey) q = q.gt("id", lastKey);
        return q.order("id").limit(size);
      });
    }
  }));
  const users = usersByChunk.flat();
  const profilesBy = new Map<string, Profile[]>();
  for (const p of profiles) { const l = profilesBy.get(p.created_by) ?? []; l.push(p); profilesBy.set(p.created_by, l); }
  const extras = new Map<string, V2QrExtra>();
  for (const u of users) {
    const e = extras.get(u.onboarded_source_id) ?? { live: 0, draft: 0, fieldsAll: emptyFields(), fieldsLive: emptyFields() };
    const ps = profilesBy.get(u.id) ?? [];
    if (ps.some(p => p.lifecycle_status === "live")) e.live++;
    else if (ps.some(p => p.lifecycle_status === "draft")) e.draft++;
    for (const p of ps) { if (p.lifecycle_status === "live" || p.lifecycle_status === "draft") addProfile(e.fieldsAll, p); if (p.lifecycle_status === "live") addProfile(e.fieldsLive, p); }
    extras.set(u.onboarded_source_id, e);
  }

  const created = new Map(links.map(l => [l.link_id, l.created_at]));
  const coordIds = [...new Set(links.map(l => l.coordinator_org_id).filter((c): c is string => !!c && inScope.has(c)))];
  const perCoord: V2Qr[][] = Array.from({ length: coordIds.length }, () => []);
  let nextCoord = 0;
  let qrsFailed = false;
  await Promise.all(Array.from({ length: Math.min(5, coordIds.length) }, async () => {
    while (nextCoord < coordIds.length) {
      const index = nextCoord++;
      const c = coordIds[index];
      if (!c) continue;
      try {
        perCoord[index] = (await loadCoordinatorQrs(instance, c)).map(q => ({
          ...q, coordinatorId: c, createdAt: created.get(q.linkId) ?? null,
          extra: extras.get(q.linkId) ?? { live: 0, draft: 0, fieldsAll: emptyFields(), fieldsLive: emptyFields() },
        }));
      } catch (error) {
        qrsFailed = true;
        console.error("Couldn't load pilot coordinator QR codes", { instance, coordinatorId: c, error });
      }
    }
  }));
  const allQrs = perCoord.flat().sort((a, b) => b.brought - a.brought);
  const qrs = allQrs.slice(0, 2000);
  return { seekers, names, jobs: { listings, openings, byCoord }, qrs, qrsCapped: allQrs.length > qrs.length, qrsFailed };
}
