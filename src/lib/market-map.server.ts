// Market map read. Read-only: live seekers and jobs with their pins, plus applications, from both Blue Dots projects.
import { blueDotsClient } from "./blue-dots-auth.server";
import { readAll } from "./read-all.server";
import { buildMarketData, toItem, JOB, SEEKER, type RawAction, type RawItem } from "./market-map.model";
import type { Instance, MarketData } from "@/components/market-map/datasets";

const STATE = ["role", "positions", "jobProviderName", "itiTrade", "nameOfJobRolesInterestedIn", "polytechnicDiploma", "vocationalTrainingOther", "collegeQualification", "schoolQualification", "educationCategory"];
const COLS = ["item_id,instance,item_type,lat,lng,is_default_geo,created_at", ...STATE.map((k) => `${k}:item_state->>${k}`)].join(",");
const TTL = 10 * 60_000;
// Finished values only: a pending promise shared across requests breaks on Workers.
let cache: { at: number; data: MarketData } | null = null;

async function readInstance(instance: Instance) {
  const db = blueDotsClient(instance);
  const items = (type: string) => readAll<RawItem>("item_id", (k, n) => {
    let q = db.from("bluedot_items").select(COLS).eq("instance", instance).eq("item_type", type).eq("lifecycle_status", "live").eq("item_network", "blue_dot");
    if (k) q = q.gt("item_id", k);
    return q.order("item_id").limit(n) as unknown as PromiseLike<{ data: RawItem[] | null; error: { message: string } | null }>;
  }, 1000, 1000);
  const [seekers, jobs, actions] = await Promise.all([
    items(SEEKER), items(JOB),
    readAll<RawAction>("action_id", (k, n) => {
      let q = db.from("bluedot_item_actions").select("action_id,instance,source_item_id,target_item_id,source_item_type,target_item_type,action_status,created_at").eq("instance", instance).eq("action_type", "apply");
      if (k) q = q.gt("action_id", k);
      return q.order("action_id").limit(n);
    }, 1000, 1000),
  ]);
  const live = [...seekers, ...jobs].map(toItem);
  // Applications count whatever the item's status is today, so look up the pins of those no longer live
  // (and the employer name, so applications to an old test posting stay out too).
  const have = new Set(live.map((i) => i.id));
  const missing = [...new Set(actions.flatMap((a) => [a.source_item_id, a.target_item_id]))].filter((id) => id && !have.has(id));
  const chunks = Array.from({ length: Math.ceil(missing.length / 100) }, (_, i) => missing.slice(i * 100, i * 100 + 100));
  const past: ReturnType<typeof toItem>[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, chunks.length) }, async () => {
    while (next < chunks.length) {
      const { data, error } = await db.from("bluedot_items").select("item_id,instance,item_type,lat,lng,is_default_geo,created_at,jobProviderName:item_state->>jobProviderName").eq("instance", instance).in("item_id", chunks[next++]);
      if (error) throw new Error(error.message);
      past.push(...((data ?? []) as unknown as RawItem[]).map(toItem));
    }
  }));
  return { live, past, actions };
}

async function compute(): Promise<MarketData> {
  const parts = await Promise.all([readInstance("UP"), readInstance("KA")]);
  return buildMarketData(parts.flatMap((p) => p.live), parts.flatMap((p) => p.past), parts.flatMap((p) => p.actions));
}

export async function loadMarketMap(): Promise<MarketData> {
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  const data = await compute();
  cache = { at: Date.now(), data };
  return data;
}
