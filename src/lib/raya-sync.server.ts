import { cronRequestRejection, type CronKeyLoader } from "@/lib/cron-secret.server";
// Server-only Raya call mirror. List rows and heavy call details are stored separately.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { RayaApiError, rayaFetch } from "./raya-api";
import { resolveEndStage } from "./raya-end-stage";
import { fieldsOf } from "./raya-fields";

export const RETIRED_AGENT_NAMES = [
  "KKB Placeholder- Hindi Signals API",
  "KKB Placeholder- Kannada Signals API",
  "TRRAIN Kannada",
] as const;

const OPTS = { auth: { persistSession: false, autoRefreshToken: false } } as const;
const CALL_PAGE_SIZE = 100;
const DETAIL_CONCURRENCY = 3;
const DETAIL_RETRY_LIMIT = 30;
const DETAIL_RETRY_AFTER_MS = 6 * 60 * 60_000;
const DEFAULT_BUDGET_MS = 25_000;

type JsonObject = Record<string, unknown>;
type Fetcher = typeof rayaFetch;

export type RayaSyncTrigger = "cron" | "manual" | "backfill";
export type RayaSyncStatus = "running" | "ok" | "partial" | "failed" | "skipped";
export type RayaProgram = "kkb" | "dkb";

export interface RayaAgent {
  agent_id: string;
  name: string;
  program: RayaProgram;
}

export interface RayaAgentState {
  agent_id: string;
  name: string;
  program: RayaProgram;
  last_call_at: string | null;
  synced_at: string | null;
  raya_total: number | null;
  total_at: string | null;
  resume_offset: number;
}

export interface RayaCallRow {
  call_id: string;
  call_uuid: string | null;
  agent_id: string;
  agent_name: string;
  program: RayaProgram;
  direction: string | null;
  status: string | null;
  connected: boolean;
  duration_s: number | null;
  started_at: string | null;
  day: string | null;
  hour: number | null;
  phone: string | null;
  phone_key: string | null;
  recording_url: string | null;
  batch_id: string | null;
  contact_id: string | null;
  is_test: boolean;
  engaged: boolean | null;
  applied: boolean | null;
  applications: number;
  drop_reason: string | null;
  end_stage: string | null;
  fields: JsonObject;
  callback_at: string | null;
  callback_asked: boolean | null;
  synced_at: string;
}

export interface RayaSyncResult {
  id: number | null;
  trigger: RayaSyncTrigger;
  status: Exclude<RayaSyncStatus, "running">;
  startedAt: string;
  finishedAt: string;
  batches: number;
  calls: number;
  error: string | null;
}

export interface RayaSyncOptions {
  trigger?: RayaSyncTrigger;
  budgetMs?: number;
  client?: SupabaseClient;
  now?: () => number;
}

interface AgentSyncOptions {
  full: boolean;
  deadline: number;
  now?: () => number;
  fetcher?: Fetcher;
}

interface AgentSyncResult {
  calls: number;
  batches: number;
  complete: boolean;
  error: string | null;
}

function localClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Raya sync destination is unavailable");
  return createClient(url, key, OPTS);
}

function object(value: unknown): JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonObject
    : null;
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const out = String(value).trim();
  return out || null;
}

function integer(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : null;
}

function nullableBoolean(value: unknown): boolean | null {
  if (value === true || value === false) return value;
  if (value === null || value === undefined || value === "") return null;
  const normalized = String(value).trim().toLowerCase();
  if (["yes", "true", "1", "y"].includes(normalized)) return true;
  if (["no", "false", "0", "n"].includes(normalized)) return false;
  return null;
}

function errorText(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 500);
}

class RayaDetailStoreError extends Error {}

function detailPassError(error: unknown, deadline: number, now: () => number): string | null {
  if (error instanceof RayaDetailStoreError) return errorText(error);
  if (error instanceof RayaApiError
    && (error.status === 401 || error.status === 429 || error.status >= 500)) {
    return errorText(error);
  }
  if (now() >= deadline) return "Time budget reached while fetching call details";
  return null;
}

function fetchWithinBudget(fetcher: Fetcher, path: string, deadline: number, now: () => number) {
  const timeoutMs = Math.max(1, Math.min(5_000, deadline - now()));
  return fetcher(path, {
    method: "GET",
    signal: AbortSignal.timeout(timeoutMs),
  }, { maxAttempts: 2, baseDelayMs: 250, deadline });
}

/** Raya's naive call timestamps are IST; explicit offsets and UTC timestamps are honoured. */
export function parseRayaTimestamp(value: unknown): string | null {
  let raw = text(value);
  if (!raw) return null;
  raw = raw.replace(/\s+IST$/i, "").trim();
  // Any fraction length is matched (Python/Postgres send microseconds) and cut to milliseconds before parsing.
  const dateMatch = raw.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?)(\.\d+)?)?/);
  if (dateMatch) {
    const day = dateMatch[1];
    const time = dateMatch[2] ?? "00:00:00";
    const withTime = `${day}T${time}${(dateMatch[3] ?? "").slice(0, 4)}`;
    const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
    const zone = hasZone ? raw.slice(dateMatch[0].length).trim() : "+05:30";
    const parsed = new Date(`${withTime}${zone}`);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
  }
  const parsed = new Date(raw);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

export function callbackAsked(value: unknown): boolean | null {
  const flag = nullableBoolean(value);
  if (flag !== null) return flag;
  const normalized = String(value ?? "").trim().toLowerCase();
  if (["no.", "not requested", "none"].includes(normalized)) return false;
  return parseRayaTimestamp(value) ? true : null;
}

const IST_PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

export function istDayHour(value: unknown): { startedAt: string | null; day: string | null; hour: number | null } {
  const startedAt = parseRayaTimestamp(value);
  if (!startedAt) return { startedAt: null, day: null, hour: null };
  const parts = Object.fromEntries(
    IST_PARTS.formatToParts(new Date(startedAt)).map((part) => [part.type, part.value]),
  );
  const day = `${parts.year ?? ""}-${parts.month ?? ""}-${parts.day ?? ""}`;
  const hour = Number(parts.hour);
  return {
    startedAt,
    day: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null,
    hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : null,
  };
}

export function phoneKey(value: unknown): string | null {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits ? digits.slice(-10) : null;
}

/** Uses field names captured from real Raya call/contact/detail responses in this project. */
export function mapRayaCall(value: unknown, agent: RayaAgent, syncedAt: string): RayaCallRow | null {
  const call = object(value);
  if (!call) return null;
  const numericId = text(call.id);
  const uuid = text(call.uuid);
  const callId = numericId ?? uuid;
  if (!callId) return null;
  const outputs = object(call.call_output) ?? {};
  const status = text(call.outcome) ?? text(call.status);
  const phone = text(call.to_number) ?? text(call.phone) ?? text(call.contact_phone);
  const started = istDayHour(call.call_start_time ?? call.start_time ?? call.created_at);
  return {
    call_id: callId,
    call_uuid: uuid ?? (numericId ? null : callId),
    agent_id: agent.agent_id,
    agent_name: agent.name,
    program: agent.program,
    direction: text(call.direction),
    status,
    connected: status?.toLowerCase() === "completed",
    duration_s: integer(call.call_duration ?? call.duration),
    started_at: started.startedAt,
    day: started.day,
    hour: started.hour,
    phone,
    phone_key: phoneKey(phone),
    recording_url: text(call.call_recording_url ?? call.enhanced_recording_url ?? call.recording_url),
    batch_id: text(call.batch_id),
    contact_id: text(call.contact_id),
    is_test: nullableBoolean(call.is_test ?? call.test_flag) ?? false,
    engaged: nullableBoolean(outputs.call_engaged),
    applied: nullableBoolean(outputs.applied_to_job),
    applications: integer(outputs.applications_count) ?? 0,
    drop_reason: text(outputs.drop_reason),
    end_stage: null,
    fields: fieldsOf(outputs) ?? {},
    callback_at: parseRayaTimestamp(outputs.callback_requested),
    callback_asked: callbackAsked(outputs.callback_requested),
    synced_at: syncedAt,
  };
}

function listPayload(value: unknown): { items: unknown[]; total: number | null } {
  if (Array.isArray(value)) return { items: value, total: null };
  const payload = object(value);
  if (!payload) throw new Error("Raya returned a malformed list payload");
  const candidates = [payload.calls, payload.items, payload.data, payload.results, payload.batches];
  const items = candidates.find(Array.isArray) as unknown[] | undefined;
  if (!items) throw new Error("Raya returned a list payload without an array");
  const pagination = object(payload.pagination);
  return {
    items,
    total: integer(payload.total ?? payload.total_count ?? pagination?.total),
  };
}

function detailObject(value: unknown): JsonObject | null {
  const payload = object(value);
  if (!payload) return null;
  if ("call" in payload) return object(payload.call);
  if ("data" in payload) return object(payload.data);
  return payload;
}

function mapRayaBatch(value: unknown, agent: RayaAgent, syncedAt: string): JsonObject | null {
  const batch = object(value);
  const batchId = text(batch?.id ?? batch?.batch_id ?? batch?.batchId);
  if (!batch || !batchId) return null;
  return {
    batch_id: batchId,
    name: text(batch.name ?? batch.batch_name),
    agent_id: agent.agent_id,
    agent_name: agent.name,
    status: text(batch.status),
    total_contacts: integer(batch.total_contacts ?? batch.totalContacts ?? batch.total),
    created_at: parseRayaTimestamp(batch.created_at ?? batch.createdAt),
    synced_at: syncedAt,
    raw: batch,
  };
}

async function saveAgentProgress(
  db: SupabaseClient,
  agent: RayaAgent,
  state: RayaAgentState | undefined,
  patch: Partial<RayaAgentState>,
): Promise<void> {
  const { error } = await db.from("raya_agents").upsert({
    agent_id: agent.agent_id,
    name: agent.name,
    program: agent.program,
    last_call_at: state?.last_call_at ?? null,
    synced_at: state?.synced_at ?? null,
    raya_total: state?.raya_total ?? null,
    total_at: state?.total_at ?? null,
    resume_offset: state?.resume_offset ?? 0,
    active: !RETIRED_AGENT_NAMES.includes(agent.name as typeof RETIRED_AGENT_NAMES[number]),
    ...patch,
  }, { onConflict: "agent_id" });
  if (error) throw new Error(error.message);
}

async function enrichConnectedCalls(
  db: SupabaseClient,
  rows: RayaCallRow[],
  deadline: number,
  now: () => number,
  fetcher: Fetcher,
  knownMissing = false,
): Promise<{ complete: boolean; error: string | null }> {
  const connected = rows.filter((row) => row.connected);
  if (!connected.length) return { complete: true, error: null };
  let missing = connected;
  if (!knownMissing) {
    const { data: existing, error: existingError } = await db.from("raya_call_details")
      .select("call_id")
      .in("call_id", connected.map((row) => row.call_id));
    if (existingError) return { complete: false, error: existingError.message };
    const present = new Set((existing ?? []).map((row) => String((row as JsonObject).call_id ?? "")));
    missing = connected.filter((row) => !present.has(row.call_id));
  }
  let cursor = 0;
  let stopped: string | null = null;

  const workers = Array.from({ length: Math.min(DETAIL_CONCURRENCY, missing.length) }, async () => {
    while (!stopped) {
      if (now() >= deadline) {
        stopped = "Time budget reached while fetching call details";
        break;
      }
      const row = missing[cursor];
      cursor += 1;
      if (!row) break;
      try {
        const uuid = row.call_uuid ?? row.call_id;
        const raw = await fetchWithinBudget(fetcher, `/call/${encodeURIComponent(uuid)}`, deadline, now);
        const detail = detailObject(raw);
        if (!detail) throw new Error("Raya returned a malformed call detail payload");
        const outputs = object(detail.call_output) ?? {};
        const transcript = detail.call_transcript ?? detail.transcript ?? null;
        const recording = text(detail.call_recording_url ?? detail.enhanced_recording_url ?? detail.recording_url)
          ?? row.recording_url;
        const attemptedAt = new Date(now()).toISOString();
        const { error: callError } = await db.from("raya_calls").update({
          recording_url: recording,
          fields: fieldsOf(outputs) ?? {},
          engaged: nullableBoolean(outputs.call_engaged),
          applied: nullableBoolean(outputs.applied_to_job),
          applications: integer(outputs.applications_count) ?? 0,
          drop_reason: text(outputs.drop_reason),
          end_stage: resolveEndStage(transcript, row.duration_s, row.started_at, now(), row.end_stage),
          callback_at: parseRayaTimestamp(outputs.callback_requested),
          callback_asked: callbackAsked(outputs.callback_requested),
          synced_at: attemptedAt,
          detail_error: null,
          detail_attempts: 0,
          detail_attempted_at: attemptedAt,
        }).eq("call_id", row.call_id);
        if (callError) throw new RayaDetailStoreError(callError.message);
        const { error: detailError } = await db.from("raya_call_details").upsert({
          call_id: row.call_id,
          transcript,
          outputs,
        }, { onConflict: "call_id" });
        if (detailError) throw new RayaDetailStoreError(detailError.message);
      } catch (error) {
        const passError = detailPassError(error, deadline, now);
        if (passError) {
          stopped = passError;
          break;
        }
        const { error: recordError } = await db.rpc("record_raya_call_detail_failure", {
          _call_id: row.call_id,
          _error: errorText(error),
          _attempted_at: new Date(now()).toISOString(),
        });
        if (recordError) {
          stopped = recordError.message;
          break;
        }
      }
    }
  });
  await Promise.all(workers);
  return { complete: stopped === null, error: stopped };
}

async function retryPendingCallDetails(
  db: SupabaseClient,
  deadline: number,
  now: () => number,
  fetcher: Fetcher,
): Promise<{ complete: boolean; error: string | null }> {
  const { data, error } = await db.rpc("get_raya_call_detail_retries", {
    _older_than: new Date(now() - DETAIL_RETRY_AFTER_MS).toISOString(),
    _limit: DETAIL_RETRY_LIMIT,
  });
  if (error) return { complete: false, error: error.message };
  const rows = (data ?? []) as unknown as RayaCallRow[];
  return enrichConnectedCalls(db, rows, deadline, now, fetcher, true);
}

async function syncBatches(
  db: SupabaseClient,
  agent: RayaAgent,
  deadline: number,
  now: () => number,
  fetcher: Fetcher,
): Promise<{ count: number; complete: boolean; error: string | null }> {
  let count = 0;
  const seen = new Set<string>();
  for (let page = 1; ; page += 1) {
    if (now() >= deadline) return { count, complete: false, error: "Time budget reached while refreshing batches" };
    try {
      const query = new URLSearchParams({ agent_id: agent.agent_id, page: String(page), page_size: "100" });
      const raw = await fetchWithinBudget(fetcher, `/batch?${query.toString()}`, deadline, now);
      const { items } = listPayload(raw);
      const rows = items.map((item) => mapRayaBatch(item, agent, new Date(now()).toISOString()))
        .filter((row): row is JsonObject => row !== null);
      if (rows.length) {
        const { error } = await db.from("raya_batches").upsert(rows, { onConflict: "batch_id" });
        if (error) throw new Error(error.message);
        count += rows.length;
      }
      // Stop on an empty page, or a repeated page if Raya ignores `page`.
      let fresh = 0;
      for (const row of rows) {
        const id = String(row.batch_id);
        if (!seen.has(id)) { seen.add(id); fresh += 1; }
      }
      if (items.length === 0 || fresh === 0) return { count, complete: true, error: null };
    } catch (error) {
      return { count, complete: false, error: errorText(error) };
    }
  }
}

/** Sync one agent. Interrupted passes retain their offset and never advance the watermark. */
export async function syncRayaAgent(
  db: SupabaseClient,
  agent: RayaAgent,
  state: RayaAgentState | undefined,
  options: AgentSyncOptions,
): Promise<AgentSyncResult> {
  const now = options.now ?? Date.now;
  const fetcher = options.fetcher ?? rayaFetch;
  let offset = Math.max(0, state?.resume_offset ?? 0);
  let newest = state?.last_call_at ?? null;
  let total = state?.raya_total ?? null;
  let calls = 0;
  let reachedWatermark = false;
  let complete = false;
  let failure: string | null = null;
  const watermarkMs = state?.last_call_at ? Date.parse(state.last_call_at) - 3 * 60 * 60_000 : null;

  while (now() < options.deadline && !complete && !failure) {
    try {
      const query = new URLSearchParams({
        agent_id: agent.agent_id,
        limit: String(CALL_PAGE_SIZE),
        offset: String(offset),
      });
      const raw = await fetchWithinBudget(fetcher, `/call?${query.toString()}`, options.deadline, now);
      const payload = listPayload(raw);
      if (payload.total !== null) total = payload.total;
      const rows: RayaCallRow[] = [];
      for (const item of payload.items) {
        const row = mapRayaCall(item, agent, new Date(now()).toISOString());
        if (!row) continue;
        const startedMs = row.started_at ? Date.parse(row.started_at) : null;
        if (!options.full && watermarkMs !== null && startedMs !== null && startedMs < watermarkMs) {
          reachedWatermark = true;
          continue;
        }
        rows.push(row);
        if (row.started_at && (!newest || Date.parse(row.started_at) > Date.parse(newest))) newest = row.started_at;
      }
      if (rows.length) {
        // List payloads do not carry a reliable stage; never erase a stage derived from details.
        const listRows = rows.map((row) => {
          const { end_stage: _endStage, ...listRow } = row;
          const item = payload.items.find((value) => {
            const call = object(value);
            return text(call?.id ?? call?.uuid) === row.call_id;
          });
          const outputs = object(object(item)?.call_output);
          if (!outputs || !Object.keys(outputs).length) {
            const { fields: _fields, callback_at: _callbackAt, callback_asked: _callbackAsked,
              recording_url: _recording, engaged: _engaged, applied: _applied,
              applications: _applications, drop_reason: _drop, ...lean } = listRow;
            return lean;
          }
          return listRow;
        });
        // PostgREST bulk writes use a shared column set. Keep rich and lean rows separate,
        // otherwise missing keys in a mixed batch can be filled with null/defaults.
        for (const group of [listRows.filter((row) => "fields" in row), listRows.filter((row) => !("fields" in row))]) {
          if (!group.length) continue;
          const { error } = await db.from("raya_calls").upsert(group, { onConflict: "call_id" });
          if (error) throw new Error(error.message);
        }
        calls += rows.length;
      }
      const details = await enrichConnectedCalls(db, rows, options.deadline, now, fetcher);
      if (!details.complete) {
        failure = details.error ?? "Call detail sync was interrupted";
        break;
      }
      offset += payload.items.length;
      complete = reachedWatermark || payload.items.length === 0;
    } catch (error) {
      failure = errorText(error);
    }
  }

  if (!complete && !failure) failure = "Time budget reached; the next run will resume";
  if (complete) {
    const { data: latestStored, error: latestError } = await db.from("raya_calls")
      .select("started_at")
      .eq("agent_id", agent.agent_id)
      // Postgres sorts NULL first in DESC: a call with no start time must not hide the latest one.
      .order("started_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    if (latestError) {
      complete = false;
      failure = latestError.message;
    } else {
      newest = text((latestStored as JsonObject | null)?.started_at) ?? newest;
    }
  }
  try {
    await saveAgentProgress(db, agent, state, complete ? {
      last_call_at: newest,
      synced_at: new Date(now()).toISOString(),
      raya_total: total,
      total_at: total === null ? state?.total_at ?? null : new Date(now()).toISOString(),
      resume_offset: 0,
    } : {
      raya_total: total,
      total_at: total === null ? state?.total_at ?? null : new Date(now()).toISOString(),
      resume_offset: offset,
    });
  } catch (error) {
    failure = errorText(error);
    complete = false;
  }

  let batches = 0;
  if (complete) {
    const batchResult = await syncBatches(db, agent, options.deadline, now, fetcher);
    batches = batchResult.count;
    if (!batchResult.complete) {
      failure = failure ?? batchResult.error ?? "Batch refresh incomplete";
    }
  }
  return { calls, batches, complete, error: failure ?? (complete ? null : "Agent sync incomplete") };
}

/** Clean interrupted runs and claim the single sync run slot. */
export async function claimRayaRun(
  db: SupabaseClient,
  trigger: RayaSyncTrigger,
  startedAt: string,
  nowMs = Date.now(),
  budgetMs = integer(process.env["RAYA_SYNC_BUDGET_MS"]) ?? DEFAULT_BUDGET_MS,
): Promise<number | null> {
  const staleBefore = new Date(nowMs - Math.max(1_000, budgetMs) - 2 * 60_000).toISOString();
  const { error: staleError } = await db.from("raya_sync_runs").update({
    finished_at: startedAt,
    status: "failed",
    error: "Interrupted",
  }).eq("status", "running").lt("started_at", staleBefore);
  if (staleError) throw new Error(staleError.message);
  const { data, error } = await db.from("raya_sync_runs").insert({
    trigger,
    started_at: startedAt,
    status: "running",
    batches: 0,
    calls: 0,
  }).select("id").single();
  if (error) {
    if ((error as { code?: string }).code === "23505") return null;
    throw new Error(error.message);
  }
  return Number((data as JsonObject).id);
}

export async function performRayaSync(options: RayaSyncOptions = {}): Promise<RayaSyncResult> {
  const db = options.client ?? localClient();
  const now = options.now ?? Date.now;
  const trigger = options.trigger ?? "manual";
  const configuredBudget = integer(process.env.RAYA_SYNC_BUDGET_MS) ?? DEFAULT_BUDGET_MS;
  const budgetMs = Math.max(1_000, options.budgetMs ?? configuredBudget);
  const startedAt = new Date(now()).toISOString();
  let id: number | null = null;
  let calls = 0;
  let batches = 0;
  let status: RayaSyncResult["status"] = "failed";
  let failure: string | null = null;

  try {
    id = await claimRayaRun(db, trigger, startedAt, now(), budgetMs);
    if (id === null) {
      const finishedAt = new Date(now()).toISOString();
      const message = "Another Raya sync is already running";
      await db.from("raya_sync_runs").insert({
        trigger,
        started_at: startedAt,
        finished_at: finishedAt,
        status: "skipped",
        batches: 0,
        calls: 0,
        error: message,
      });
      return { id: null, trigger, status: "skipped", startedAt, finishedAt, batches: 0, calls: 0, error: message };
    }

    const deadline = now() + budgetMs;
    const errors: string[] = [];
    const { error: unknownStageError } = await db.rpc("mark_raya_unknown_end_stages", {
      _started_before: new Date(now() - 2 * 60 * 60_000).toISOString(),
      _limit: 500,
    });
    if (unknownStageError) throw new Error(unknownStageError.message);
    const retryResult = await retryPendingCallDetails(db, deadline, now, rayaFetch);
    if (!retryResult.complete) {
      errors.push(`Call detail retries: ${retryResult.error ?? "interrupted"}`.slice(0, 300));
    }
    const { data: registry, error: registryError } = await db.from("program_agents")
      .select("agent_id,name,program")
      .order("created_at", { ascending: true })
      .limit(200);
    if (registryError) throw new Error(registryError.message);
    const agents = (registry ?? []) as unknown as RayaAgent[];
    let states: RayaAgentState[] = [];
    if (agents.length) {
      const { data, error } = await db.from("raya_agents").select("*")
        .in("agent_id", agents.map((agent) => agent.agent_id));
      if (error) throw new Error(error.message);
      states = (data ?? []) as unknown as RayaAgentState[];
    }
    const stateById = new Map(states.map((state) => [state.agent_id, state]));
    const ordered = [...agents].sort((a, b) => {
      const aSync = stateById.get(a.agent_id)?.synced_at ?? "";
      const bSync = stateById.get(b.agent_id)?.synced_at ?? "";
      return aSync.localeCompare(bSync) || a.name.localeCompare(b.name) || a.agent_id.localeCompare(b.agent_id);
    });
    for (const agent of ordered) {
      if (now() >= deadline) {
        errors.push("Time budget reached; remaining agents will continue next run");
        break;
      }
      const result = await syncRayaAgent(db, agent, stateById.get(agent.agent_id), {
        full: trigger === "backfill",
        deadline,
        now,
      });
      calls += result.calls;
      batches += result.batches;
      if (result.error || !result.complete) errors.push(`${agent.name}: ${result.error ?? "incomplete"}`.slice(0, 300));
    }
    status = errors.length ? "partial" : "ok";
    failure = errors.length ? errors.join(" | ").slice(0, 1_000) : null;
  } catch (error) {
    status = "failed";
    failure = errorText(error);
  }

  const finishedAt = new Date(now()).toISOString();
  if (id !== null) {
    const { error } = await db.from("raya_sync_runs").update({
      finished_at: finishedAt,
      status,
      batches,
      calls,
      error: failure,
    }).eq("id", id);
    if (error) {
      status = "failed";
      failure = `${failure ? `${failure} | ` : ""}${error.message}`.slice(0, 1_000);
    }
  }
  return { id, trigger, status, startedAt, finishedAt, batches, calls, error: failure };
}

/** Shared by the public cron route and its tests; no credential is ever returned. */
export function rayaSyncSecretRejection(request: Request, load?: CronKeyLoader): Promise<Response | null> {
  return cronRequestRejection(request, "raya_sync", load);
}

export async function loadRayaSyncDashboard(): Promise<unknown> {
  const db = localClient();
  const { data, error } = await db.rpc("get_raya_sync_dashboard");
  if (error) throw new Error(error.message);
  return data;
}
