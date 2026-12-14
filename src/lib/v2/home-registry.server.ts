// Registry counts for Home and the city pages: head-only count queries on the Blue Dots source DB.
import { blueDotsClient } from "@/lib/blue-dots-auth.server";
import { istBounds, type RegistryBrief, type RegistryCounts } from "./home-registry";

type Range = { from: string; to: string; prevFrom: string; prevTo: string };

async function countsFor(instance: "UP" | "KA", r: Range): Promise<RegistryCounts> {
  const db = blueDotsClient(instance);
  const now = istBounds(r.from, r.to);
  const prev = istBounds(r.prevFrom, r.prevTo);
  // Head-only count: no rows leave the source DB.
  const count = async (table: string, key: string, eq: Record<string, string>, created: { gte?: string; lt: string }) => {
    let q = db.from(table).select(key, { count: "exact", head: true }).eq("instance", instance);
    for (const [col, value] of Object.entries(eq)) q = q.eq(col, value);
    if (created.gte) q = q.gte("created_at", created.gte);
    const { count: n, error } = await q.lt("created_at", created.lt);
    if (error) throw new Error(`Could not count ${table}`);
    return n ?? 0;
  };
  const status = (table: string, key: string, s: string, lt: string) => count(table, key, { lifecycle_status: s }, { lt });
  const applies = (b: { gte: string; lt: string }) => count("bluedot_item_actions", "action_id", { action_type: "apply" }, b);
  const [liveSeekers, liveSeekersPrev, draftSeekers, liveJobs, liveJobsPrev, draftJobs, applications, applicationsPrev] = await Promise.all([
    status("bluedot_seeker_profiles", "item_id", "live", now.lt),
    status("bluedot_seeker_profiles", "item_id", "live", prev.lt),
    status("bluedot_seeker_profiles", "item_id", "draft", now.lt),
    status("bluedot_job_postings", "item_id", "live", now.lt),
    status("bluedot_job_postings", "item_id", "live", prev.lt),
    status("bluedot_job_postings", "item_id", "draft", now.lt),
    applies(now),
    applies(prev),
  ]);
  return { liveSeekers, liveSeekersPrev, draftSeekers, liveJobs, liveJobsPrev, draftJobs, applications, applicationsPrev };
}

export async function loadRegistryBrief(r: Range): Promise<RegistryBrief> {
  const asOf = new Date().toISOString();
  const settle = async (i: "UP" | "KA") => {
    try { return { ok: true as const, counts: await countsFor(i, r) }; }
    catch (e) { console.error("[home-registry]", i, e); return { ok: false as const, error: "Blue Dots registry could not be read" }; }
  };
  const [UP, KA] = await Promise.all([settle("UP"), settle("KA")]);
  return { asOf, cities: { UP, KA } };
}
