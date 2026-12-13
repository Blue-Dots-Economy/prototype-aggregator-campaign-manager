// Account-wide concurrency budget across all Raya batches.
// Raya gives ONE pool (default 20) shared by every agent / program.

import { createServerFn } from "@tanstack/react-start";
import { delay, rayaFetch } from "./raya-api";

export const CONCURRENCY_CAP_DEFAULT = 20;

const ACTIVE_STATUSES = new Set([
  "running",
  "scheduled",
  "processing",
  "in_progress",
  "in progress",
  "active",
  "queued",
  "pending",
  "started",
  "live",
]);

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
export const MAX_BATCH_PAGES = 5;

async function rayaListAgentBatches(agentId: string): Promise<{ items: any[]; truncated: boolean }> {
  const out: any[] = [];
  for (let page = 1; page <= MAX_BATCH_PAGES; page++) {
    const qs = new URLSearchParams({ agent_id: agentId, page: String(page), page_size: "100" });
    const parsed = await rayaFetch(`/batch?${qs.toString()}`, { method: "GET" }) as any;
    const items = parsed?.items ?? parsed?.data ?? parsed?.batches ?? (Array.isArray(parsed) ? parsed : null);
    if (!Array.isArray(items)) throw new Error("Raya returned an invalid batch list");
    out.push(...items);
    if (items.length < 100) return { items: out, truncated: false };
  }
  // Cap hit: older batches were not checked, so usage is only partially known.
  return { items: out, truncated: true };
}

function pickConcurrency(item: any): number {
  const c =
    item?.concurrency ??
    item?.max_concurrency ??
    item?.parallel_calls ??
    item?.parallelCalls ??
    item?.schedule?.concurrency ??
    item?.settings?.concurrency ??
    0;
  const n = Number(c);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export const getConcurrencyUsage = createServerFn({ method: "GET" })
  .inputValidator((d: { cap?: number }) => d ?? {})
  .handler(async ({ data }) => {
    const { requireSessionRead } = await import("./write-auth.server");
    await requireSessionRead();
    const cap = Number.isFinite(data?.cap) && (data!.cap as number) > 0
      ? (data!.cap as number)
      : CONCURRENCY_CAP_DEFAULT;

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
    // Sequential to respect Raya's API request-rate limit; avoid parallel bursts across agents.
    for (const a of agents ?? []) {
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
  });
