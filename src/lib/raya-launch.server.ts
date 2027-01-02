import { delay, rayaFetch, RayaApiError } from "./raya-api";
import { rayaLaunchRefusal, type RayaLaunchPolicyInput } from "./raya-launch-policy";

export interface RayaContact {
  contact_name: string;
  contact_phone: string;
  country_code: string;
  [extra: string]: any;
}

export interface RayaSchedule {
  timezone: string;
  start_time: string;
  end_time: string;
  days: number[];
}

export interface CreateRayaBatchInput extends RayaLaunchPolicyInput {
  agentId: string;
  batchName: string;
  contacts: RayaContact[];
}

export type CreateRayaBatchResult =
  | { ok: true; batchId: string; totalRows?: any; validRows?: any; invalidRows?: any; contactsInserted?: any; message?: any }
  | { ok: false; batchId: null; validation: { message: any; totalRows?: any; validRows?: any; invalidRows?: any; errors: any[] } };

export interface StartRayaBatchInput extends RayaLaunchPolicyInput {
  batchId: string;
  schedule?: RayaSchedule;
  maxRetries?: number;
  retryAfterHrs?: number;
  concurrency: number;
  selectedStatuses?: string[];
}

/** Server-side city/agent guard shared by manual, master, individual-call and Autopilot launches. */
export async function assertRayaLaunchAllowed(input: RayaLaunchPolicyInput): Promise<void> {
  let refusal = rayaLaunchRefusal(input);
  if (refusal) throw new Error(refusal);
  // Always check the stored agent name too: a client-sent agentName must not replace it.
  if (input.agentId) {
    const { sbFor } = await import("./db.server");
    // An agent can be saved under both KKB and DKB, so check every stored row.
    const { data: agents, error } = await sbFor().from("program_agents").select("agent_id,name").eq("agent_id", input.agentId);
    if (error) throw new Error(error.message);
    for (const agent of agents ?? []) refusal ??= rayaLaunchRefusal({ ...input, agentName: agent.name });
  }
  if (refusal) throw new Error(refusal);
}

async function batchLaunchContext(batchId: string): Promise<RayaLaunchPolicyInput> {
  // launched_batches (saveLaunchedBatch) and raya_batches (Raya sync) are written to the current project only,
  // so read them there: sbFor() would look in the cutover/pilot project, miss the batch and skip this check.
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: launched, error } = await db.from("launched_batches")
    .select("agent_id,agent_name,batch_name,region,city_campaign,language").eq("batch_id", batchId).maybeSingle();
  if (error) throw new Error(error.message);
  if (launched) return {
    batchId,
    agentId: launched.agent_id ?? undefined,
    agentName: launched.agent_name ?? undefined,
    batchName: launched.batch_name ?? undefined,
    region: launched.region,
    cityCampaign: launched.city_campaign,
    language: launched.language,
  };
  const { data: batch, error: batchError } = await db.from("raya_batches")
    .select("agent_id,name,raw").eq("batch_id", batchId).maybeSingle(); // raya_batches names the column `name` (mapRayaBatch)
  if (batchError) throw new Error(batchError.message);
  const raw = batch?.raw && typeof batch.raw === "object" && !Array.isArray(batch.raw)
    ? batch.raw as Record<string, any> : {};
  return {
    batchId,
    agentId: batch?.agent_id ?? undefined,
    batchName: batch?.name ?? undefined,
    region: raw["region"] ?? raw["_region"] ?? null,
    cityCampaign: raw["city_campaign"] ?? null,
    language: raw["language"] ?? null,
  };
}

/** Shared server implementation behind rayaCreateBatch; authorization stays in its caller. */
export async function createRayaBatch(data: CreateRayaBatchInput): Promise<CreateRayaBatchResult> {
  await assertRayaLaunchAllowed(data);
  const body = { agent_id: data.agentId, batch_name: data.batchName, contacts: data.contacts };
  let res: any;
  try {
    res = await rayaFetch("/batch", { method: "POST", json: body });
  } catch (e) {
    // A 5xx may still have created the batch, so only a 4xx counts as a plain validation refusal.
    if (e instanceof RayaApiError && e.status < 500 && e.body && typeof e.body === "object") {
      const b = e.body as Record<string, any>;
      if (b.status === "error" || Array.isArray(b.errors)) {
        return {
          ok: false as const,
          batchId: null,
          validation: {
            message: b.message ?? "Validation failed",
            totalRows: b.totalRows,
            validRows: b.validRows,
            invalidRows: b.invalidRows,
            errors: Array.isArray(b.errors) ? b.errors : [],
          },
        };
      }
    }
    throw e;
  }

  const r = (res ?? {}) as Record<string, any>;
  const rawId = r.batchId ?? r.batch_id ?? r.id ?? r.data?.batchId ?? r.data?.batch_id
    ?? r.data?.id ?? r.batch?.id ?? r.batch?.batchId;
  if (r.status === "error" || (!rawId && typeof r.invalidRows === "number" && r.invalidRows > 0)) {
    return {
      ok: false as const,
      batchId: null,
      validation: {
        message: r.message ?? "Validation failed",
        totalRows: r.totalRows,
        validRows: r.validRows,
        invalidRows: r.invalidRows,
        errors: Array.isArray(r.errors) ? r.errors : [],
      },
    };
  }
  if (!rawId) throw new Error("Raya did not return a batchId.");
  return {
    ok: true as const,
    batchId: String(rawId),
    totalRows: r.totalRows,
    validRows: r.validRows,
    invalidRows: r.invalidRows,
    contactsInserted: r.contactsInserted,
    message: r.message,
  };
}

// shortcut: in-process only, multi-instance needs a DB lock.
let launchLock: Promise<unknown> = Promise.resolve();
function withLaunchLock<T>(fn: () => Promise<T>): Promise<T> {
  // A hung earlier launch must not block every later one: wait at most 90 s for it.
  const prev = Promise.race([launchLock, new Promise((r) => setTimeout(r, 90_000))]);
  const run = prev.then(fn, fn);
  launchLock = run.catch(() => undefined);
  return run;
}

/** Raya gave no clear answer to a start (5xx, timeout, lost connection): calls may be running. */
export class StartUnknownError extends Error {}

/** Shared server implementation behind rayaStartBatch; authorization stays in its caller. */
export async function startRayaBatch(data: StartRayaBatchInput): Promise<Record<string, any>> {
  // Check the client's fields and the stored batch context separately, so neither can mask the other.
  await assertRayaLaunchAllowed(data);
  await assertRayaLaunchAllowed(await batchLaunchContext(data.batchId));
  const { CONCURRENCY_CAP_DEFAULT } = await import("./concurrency.functions");
  const { readConcurrencyUsage } = await import("./concurrency-usage.server");
  const { checkLaunchCapacity } = await import("./launch-safety");
  // Serialize capacity check + start so two launches cannot both pass the same check.
  return withLaunchLock(async () => {
    await delay(1_500);
    const usage = await readConcurrencyUsage(CONCURRENCY_CAP_DEFAULT);
    // A retried start of this same batch must not count its own lines against it.
    const used = usage.batches.filter((b) => b.batchId !== data.batchId).reduce((s, b) => s + b.concurrency, 0);
    const capacity = checkLaunchCapacity(data.concurrency, { used, partial: usage.partial }, CONCURRENCY_CAP_DEFAULT);
    if (!capacity.ok) throw new Error(capacity.reason);
    const body: Record<string, any> = {};
    if (data.schedule) body.schedule = data.schedule;
    if (typeof data.maxRetries === "number") body.max_retries = data.maxRetries;
    if (typeof data.retryAfterHrs === "number") body.retry_after_hrs = data.retryAfterHrs;
    body.concurrency = data.concurrency;
    body.selected_statuses = data.selectedStatuses && data.selectedStatuses.length ? data.selectedStatuses : ["Pending"];
    try {
      return (await rayaFetch(`/batch/${encodeURIComponent(data.batchId)}/start`, {
        method: "POST", json: body,
      })) as Record<string, any>;
    } catch (e) {
      if (e instanceof RayaApiError && e.status < 500) throw e;
      throw new StartUnknownError(e instanceof Error ? e.message : "No answer from Raya");
    }
  });
}
