import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { agentCity } from "./results-cities";
import type { CampaignBatchHeader, CampaignBatchPeer, CampaignBatchStat, CampaignDeepData } from "./campaign-deep";
import type { BatchDeepResult, CampaignDeepResult } from "./campaign-batches.functions";

type Program = "kkb" | "dkb";
type Scope = { program: Program; dateFrom: string | null; cityCampaign?: string };
type RegisteredAgent = { agent_id: string; name: string; program: Program; city: ReturnType<typeof agentCity> };
type LaunchedLink = { batch_id: string; agent_id: string | null; city_campaign?: string | null };

function client(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Campaign batch data is unavailable");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function context(input: { program: Program }) {
  const { requireSessionRead } = await import("./write-auth.server");
  await requireSessionRead();
  const { campaignReadScope } = await import("./blue-dots-auth.server");
  const scope = await campaignReadScope({ program: input.program, dateFrom: null }) as Scope;
  const db = client();
  const { data, error } = await db.from("program_agents").select("agent_id,name,program")
    .eq("program", scope.program).limit(201);
  if (error) throw new Error(error.message);
  if ((data?.length ?? 0) > 200) throw new Error("Campaign reporting supports up to 200 registered agents");
  const registry = (data ?? []) as RegisteredAgent[];
  const agents = registry.map((agent) => ({ ...agent, city: agentCity(agent) }));
  return { db, scope, agents, byId: new Map(agents.map((agent) => [agent.agent_id, agent])) };
}
type ReadContext = Awaited<ReturnType<typeof context>>;

function expectedCity(scope: Scope): "hubli" | null {
  return scope.cityCampaign === "Hubli-Dharwad" ? "hubli" : null;
}
function registeredBatchIds(
  c: ReadContext,
  rows: Array<{ batch_id: string; agent_id: string | null }>,
): string[] {
  const city = expectedCity(c.scope);
  return [...new Set(rows.filter((row) => {
    const agent = row.agent_id ? c.byId.get(row.agent_id) : undefined;
    return agent && (!city || agent.city === city);
  }).map((row) => row.batch_id))];
}
async function launchedLinks(db: SupabaseClient, ids: string[], cityCampaign?: string): Promise<LaunchedLink[]> {
  if (!ids.length) return [];
  let query = db.from("launched_batches").select("batch_id,agent_id,city_campaign").in("batch_id", ids);
  if (cityCampaign) query = query.eq("city_campaign", cityCampaign);
  const { data, error } = await query.limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as LaunchedLink[];
}
async function scopedLaunchedIds(c: ReadContext, ids: string[]): Promise<string[] | null> {
  if (!c.scope.cityCampaign) return null;
  const links = await launchedLinks(c.db, ids, c.scope.cityCampaign);
  const allowed = new Set(registeredBatchIds(c, links));
  return ids.filter((id) => allowed.has(id));
}
function rpcParams(c: ReadContext) {
  return { p_program: c.scope.program, p_from: c.scope.dateFrom };
}

export async function loadBatchCallStats(input: { program: Program; batchIds: string[] }): Promise<CampaignBatchStat[]> {
  const c = await context(input);
  if (!input.batchIds.length) return [];
  const { data: batches, error } = await c.db.from("raya_batches").select("batch_id,agent_id")
    .in("batch_id", input.batchIds).limit(100);
  if (error) throw new Error(error.message);
  const registered = registeredBatchIds(c, (batches ?? []) as Array<{ batch_id: string; agent_id: string }>);
  const scoped = await scopedLaunchedIds(c, registered);
  const ids = scoped ?? registered;
  if (!ids.length) return [];
  const { data, error: statsError } = await c.db.rpc("campaign_batch_stats", {
    p_batch_ids: ids,
    ...rpcParams(c),
  });
  if (statsError) throw new Error(statsError.message);
  return (data ?? []) as CampaignBatchStat[];
}

async function header(db: SupabaseClient, id: string): Promise<CampaignBatchHeader | null> {
  const { data, error } = await db.from("raya_batches")
    .select("batch_id,name,agent_id,agent_name,status,total_contacts,created_at,synced_at,schedule:raw->schedule")
    .eq("batch_id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as CampaignBatchHeader | null) ?? null;
}

export async function loadBatchDeep(input: { program: Program; batchId: string }): Promise<BatchDeepResult | null> {
  const c = await context(input);
  const batch = await header(c.db, input.batchId);
  if (!batch || registeredBatchIds(c, [batch]).length !== 1) return null;
  const scoped = await scopedLaunchedIds(c, [input.batchId]);
  if (scoped && !scoped.length) return null;
  const [deepResult, peersResult] = await Promise.all([
    c.db.rpc("campaign_batch_deep", { p_batch_ids: [input.batchId], ...rpcParams(c) }),
    c.db.rpc("campaign_batch_peers", { p_batch_id: input.batchId, ...rpcParams(c) }),
  ]);
  if (deepResult.error) throw new Error(deepResult.error.message);
  if (peersResult.error) throw new Error(peersResult.error.message);
  let peers = (peersResult.data ?? []) as CampaignBatchPeer[];
  if (c.scope.cityCampaign) {
    const allowed = await scopedLaunchedIds(c, peers.map((peer) => peer.batch_id));
    peers = peers.filter((peer) => allowed?.includes(peer.batch_id));
  }
  return { batch, deep: deepResult.data as CampaignDeepData, peers };
}

export async function loadCampaignDeep(input: { program: Program; campaignType: string; date: string }): Promise<CampaignDeepResult> {
  const c = await context(input);
  if (c.scope.dateFrom && input.date < c.scope.dateFrom) return { batchIds: [] };
  let query = c.db.from("launched_batches").select("batch_id,agent_id,city_campaign")
    .eq("program", c.scope.program).eq("campaign_type", input.campaignType).eq("campaign_date", input.date);
  if (c.scope.cityCampaign) query = query.eq("city_campaign", c.scope.cityCampaign);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(20);
  if (error) throw new Error(error.message);
  const batchIds = registeredBatchIds(c, (data ?? []) as LaunchedLink[]).slice(0, 20);
  if (!batchIds.length) return { batchIds: [] };
  const { data: deep, error: deepError } = await c.db.rpc("campaign_batch_deep", {
    p_batch_ids: batchIds,
    ...rpcParams(c),
  });
  if (deepError) throw new Error(deepError.message);
  return { batchIds, deep: deep as CampaignDeepData };
}
