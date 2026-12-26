// Server-only: Raya line usage across every agent's active batches. Kept out of
// concurrency.functions.ts so its database code never reaches the browser bundle.
import { delay, listAllAgentBatches } from "./raya-api";
import { ACTIVE_BATCH_STATUSES, pickBatchConcurrency } from "./concurrency.model";
import { CONCURRENCY_CAP_DEFAULT } from "./concurrency.functions";

const ACTIVE_STATUSES = ACTIVE_BATCH_STATUSES;

async function sb() {
  const { sbFor } = await import("@/lib/db.server");
  return sbFor();
}

interface ActiveBatch {
  program: string;
  agentName: string;
  agentId: string;
  batchId: string;
  batchName: string;
  concurrency: number;
  status: string;
}

/** Raya gives no "running only" filter or sort guarantee, so walk at most this many pages per agent. */
export const MAX_BATCH_PAGES = 20;
const PAGE_SIZE = 100;

async function rayaListAgentBatches(agentId: string): Promise<{ items: any[]; truncated: boolean }> {
  const items = await listAllAgentBatches(agentId, PAGE_SIZE, MAX_BATCH_PAGES);
  // Cap hit: older batches were not checked, so usage is only partially known.
  return { items, truncated: items.length >= PAGE_SIZE * MAX_BATCH_PAGES };
}

function pickConcurrency(item: any): number {
  return pickBatchConcurrency(item as Record<string, unknown>);
}

/** Lines in use across every agent's active Raya batches. No auth: callers check the session. */
export async function readConcurrencyUsage(cap: number = CONCURRENCY_CAP_DEFAULT) {
    if (!process.env.RAYA_API_KEY) {
      return { cap, used: 0, available: null, batches: [] as ActiveBatch[], error: "RAYA_API_KEY not set", partial: true };
    }

    const c = await sb();
    const { data: agents, error } = await c
      .from("program_agents")
      .select("program,agent_id,name");
    if (error) {
      return { cap, used: 0, available: null, batches: [] as ActiveBatch[], error: error.message, partial: true };
    }

    const active: ActiveBatch[] = [];
    let partial = false;
    // An agent saved under both KKB and DKB must count its batches once.
    const seen = new Set<string>();
    const uniqueAgents = (agents ?? []).filter((a) => !seen.has(a.agent_id) && Boolean(seen.add(a.agent_id)));
    // Sequential to respect Raya's API request-rate limit; avoid parallel bursts across agents.
    for (const a of uniqueAgents) {
      try {
        const { items, truncated } = await rayaListAgentBatches(a.agent_id);
        if (truncated) partial = true;
        for (const item of items) {
          const status = String(item?.status ?? "").toLowerCase().trim();
          if (!ACTIVE_STATUSES.has(status)) continue;
          const concurrency = pickConcurrency(item);
          if (concurrency <= 0) continue;
          active.push({
            program: String(a.program),
            agentName: String(a.name ?? a.agent_id),
            agentId: String(a.agent_id),
            batchId: String(item.id ?? item.batch_id ?? item.batchId ?? ""),
            batchName: String(item.name ?? item.batch_name ?? "—"),
            concurrency,
            status,
          });
        }
      } catch (e) {
        partial = true;
        console.warn("[raya] concurrency usage check skipped an agent", {
          agentId: a.agent_id,
          error: e instanceof Error ? e.message : String(e),
        });
      }
      await delay(400);
    }

    const used = active.reduce((s, b) => s + b.concurrency, 0);
    const available = partial ? null : Math.max(0, cap - used);
    return {
      cap,
      used,
      available,
      batches: active,
      partial,
      ...(partial ? { error: "Some agents could not be checked; available concurrency is unknown." } : {}),
    };
}

const USAGE_TTL_MS = 30_000;
const usageCache = new Map<number, { at: number; p: ReturnType<typeof readConcurrencyUsage> }>();

/** Same as readConcurrencyUsage, shared for 30 s per cap. Results with an error are not kept. Launch checks call the uncached one. */
export function readConcurrencyUsageCached(cap: number = CONCURRENCY_CAP_DEFAULT) {
  const hit = usageCache.get(cap);
  if (hit && Date.now() - hit.at < USAGE_TTL_MS) return hit.p;
  const fresh = readConcurrencyUsage(cap);
  usageCache.set(cap, { at: Date.now(), p: fresh });
  const drop = () => { if (usageCache.get(cap)?.p === fresh) usageCache.delete(cap); };
  void fresh.then((r) => { if (r.error) drop(); }, drop);
  return fresh;
}
