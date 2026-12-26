import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RayaApiError } from "./raya-api";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("./raya-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./raya-api")>();
  return { ...actual, rayaFetch: mocks.fetch };
});

import {
  callbackAsked,
  claimRayaRun,
  istDayHour,
  mapRayaCall,
  phoneKey,
  rayaSyncSecretRejection,
  RETIRED_AGENT_NAMES,
  performRayaSync,
  syncRayaAgent,
  type RayaAgent,
  type RayaAgentState,
} from "./raya-sync.server";

const agent: RayaAgent = { agent_id: "agent-1", name: "KKB agent", program: "kkb" };

function call(id: number, started: string, outcome = "Unanswered") {
  return {
    id,
    uuid: `uuid-${id}`,
    outcome,
    call_start_time: started,
    call_duration: id,
    to_number: "+91 98765-43210",
    call_output: {},
  };
}

function agentDb() {
  const writes: Array<{ table: string; value: unknown }> = [];
  const db = {
    from(table: string) {
      return {
        upsert(value: unknown) {
          writes.push({ table, value });
          return Promise.resolve({ error: null });
        },
        select() {
          if (table === "raya_calls") return { eq: () => ({ order: () => ({ limit: () => ({
            maybeSingle: () => Promise.resolve({ data: { started_at: "2026-12-14T11:00:00.000Z" }, error: null }),
          }) }) }) };
          return { in: () => Promise.resolve({ data: [], error: null }) };
        },
        update(value: unknown) {
          return { eq: () => {
            writes.push({ table: `${table}:update`, value });
            return Promise.resolve({ error: null });
          } };
        },
      };
    },
    rpc(name: string, value: unknown) {
      writes.push({ table: `rpc:${name}`, value });
      return Promise.resolve({ data: [], error: null });
    },
  };
  return { db: db as unknown as SupabaseClient, writes };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetch.mockImplementation(async (path: string) => {
    if (path.startsWith("/batch?")) return { items: [] };
    throw new Error(`Unexpected fetch: ${path}`);
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("Raya field normalization", () => {
  it("derives the IST calendar day and hour across UTC midnight", () => {
    expect(istDayHour("2026-12-14T20:00:00Z")).toEqual({
      startedAt: "2026-12-14T20:00:00.000Z",
      day: "2026-12-15",
      hour: 1,
    });
    expect(istDayHour("2026-12-14 20:00:00 IST")).toEqual({
      startedAt: "2026-12-14T14:30:00.000Z",
      day: "2026-12-14",
      hour: 20,
    });
    expect(istDayHour("2026-12-14T20:00:00.000Z")?.day).toBe("2026-12-15");
  });

  it("honours explicit offsets on microsecond timestamps", () => {
    expect(istDayHour("2026-12-14T20:00:00.123456+00:00").startedAt).toBe("2026-12-14T20:00:00.123Z");
    expect(istDayHour("2026-12-14 20:00:00.123456").startedAt).toBe("2026-12-14T14:30:00.123Z");
    expect(istDayHour("2026-12-14 20:00:00 +05:30").startedAt).toBe("2026-12-14T14:30:00.000Z");
  });

  it("keeps only the last ten phone digits", () => {
    expect(phoneKey("+91 98765-43210")).toBe("9876543210");
    expect(phoneKey("not supplied")).toBeNull();
  });

  it("maps the verified Raya call and call_output fields", () => {
    const row = mapRayaCall({
      ...call(42, "2026-12-14T20:00:00Z", "Completed"),
      direction: "outbound",
      batch_id: "batch-7",
      contact_id: "contact-9",
      call_output: {
        call_engaged: "Yes",
        applied_to_job: "No",
        applications_count: 2,
        drop_reason: "Salary too low",
        end_stage: "apply",
        jobs_shown: true,
        seeker_name: "Private Name",
        pin_code: "560001",
        callback_requested: "2026-12-20 09:15",
      },
    }, agent, "2026-12-14T21:00:00.000Z");
    expect(row).toMatchObject({
      call_id: "42",
      call_uuid: "uuid-42",
      connected: true,
      duration_s: 42,
      day: "2026-12-15",
      hour: 1,
      phone_key: "9876543210",
      batch_id: "batch-7",
      contact_id: "contact-9",
      engaged: true,
      applied: false,
      applications: 2,
      drop_reason: "Salary too low",
      end_stage: null,
      fields: {
        call_engaged: "Yes",
        applied_to_job: "No",
        applications_count: "2",
        drop_reason: "Salary too low",
        end_stage: "apply",
        jobs_shown: "Yes",
        loc_pin: "Yes",
      },
      callback_at: "2026-12-20T03:45:00.000Z",
      callback_asked: true,
    });
    expect(row?.fields).not.toHaveProperty("seeker_name");
    expect(row?.fields).not.toHaveProperty("pin_code");
    expect(row?.fields).not.toHaveProperty("callback_requested");
    const unreported = mapRayaCall(call(43, "2026-12-14T20:00:00Z"), agent, "2026-12-14T21:00:00.000Z");
    expect(unreported).toMatchObject({ connected: false, engaged: null, applied: null, applications: 0, end_stage: null });
  });

  it("parses callback datetimes as IST and distinguishes No, NA, and absence", () => {
    expect(callbackAsked("2026-12-20 09:15")).toBe(true);
    expect(callbackAsked("No")).toBe(false);
    expect(callbackAsked("NA")).toBeNull();
    expect(callbackAsked("")).toBeNull();
    expect(callbackAsked(undefined)).toBeNull();
    const no = mapRayaCall({
      ...call(44, "2026-12-14T20:00:00Z"),
      call_output: { callback_requested: "No" },
    }, agent, "2026-12-14T21:00:00.000Z");
    expect(no).toMatchObject({ callback_at: null, callback_asked: false });
  });
});

describe("Raya list payloads and batch failures", () => {
  it("parses batch rows under batches", async () => {
    const { db, writes } = agentDb();
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/call?")) return { calls: [], total: 0, offset: 0, limit: 100 };
      if (path.startsWith("/batch?")) {
        const page = new URLSearchParams(path.split("?")[1]).get("page");
        return { batches: page === "1" ? [{ id: "batch-1", status: "completed" }] : [] };
      }
      throw new Error(`Unexpected fetch: ${path}`);
    });
    const result = await syncRayaAgent(db, agent, undefined, { full: false, deadline: Date.now() + 10_000 });
    expect(result).toMatchObject({ calls: 0, batches: 1, complete: true, error: null });
    expect(writes.find((write) => write.table === "raya_batches")?.value).toEqual([
      expect.objectContaining({ batch_id: "batch-1", agent_id: agent.agent_id }),
    ]);
  });

  it("treats an empty calls array with pagination metadata as complete", async () => {
    const { db, writes } = agentDb();
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/call?")) return { calls: [], total: 0, offset: 0, limit: 100 };
      if (path.startsWith("/batch?")) return { batches: [] };
      throw new Error(`Unexpected fetch: ${path}`);
    });
    const result = await syncRayaAgent(db, agent, undefined, { full: false, deadline: Date.now() + 10_000 });
    expect(result).toMatchObject({ calls: 0, complete: true, error: null });
    expect(writes.find((write) => write.table === "raya_agents")?.value).toMatchObject({
      resume_offset: 0, raya_total: 0, synced_at: expect.any(String),
    });
    expect(mocks.fetch.mock.calls.filter(([path]) => String(path).startsWith("/call?"))).toHaveLength(1);
  });

  it("keeps calls synced and records a batch failure in the run error", async () => {
    const { db: baseDb, writes } = agentDb();
    const runUpdates: unknown[] = [];
    const db = {
      ...baseDb,
      from(table: string) {
        if (table === "program_agents") return { select: () => ({ order: () => ({ limit: async () => ({ data: [agent], error: null }) }) }) };
        if (table === "raya_sync_runs") return {
          insert: () => ({ select: () => ({ single: async () => ({ data: { id: 1 }, error: null }) }) }),
          update: (value: unknown) => ({ eq: () => {
            runUpdates.push(value);
            return Object.assign(Promise.resolve({ error: null }), { lt: async () => ({ error: null }) });
          } }),
        };
        return baseDb.from(table);
      },
    } as unknown as SupabaseClient;
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/batch?")) throw new Error("Batch refresh failed");
      if (path.startsWith("/call?")) {
        const offset = new URLSearchParams(path.split("?")[1]).get("offset");
        return { calls: offset === "0" ? [call(1, "2026-12-14T11:00:00Z")] : [], total: 1 };
      }
      throw new Error(`Unexpected fetch: ${path}`);
    });
    const agentResult = await syncRayaAgent(db, agent, undefined, { full: false, deadline: Date.now() + 10_000 });
    expect(agentResult).toMatchObject({ complete: true, calls: 1, error: "Batch refresh failed" });
    const result = await performRayaSync({ client: db, budgetMs: 10_000 });
    expect(result).toMatchObject({ status: "partial", calls: 1, batches: 0, error: "KKB agent: Batch refresh failed" });
    expect(writes.find((write) => write.table === "raya_calls")?.value).toEqual([
      expect.objectContaining({ call_id: "1" }),
    ]);
    expect(writes.find((write) => write.table === "raya_agents")?.value).toMatchObject({
      last_call_at: "2026-12-14T11:00:00.000Z", resume_offset: 0, synced_at: expect.any(String),
    });
    expect(runUpdates).toContainEqual(expect.objectContaining({
      status: "partial", calls: 1, error: "KKB agent: Batch refresh failed",
    }));
  });
});

describe("watermark and resume", () => {
  it("re-lists within the three-hour lookback and advances only to the newest stored call", async () => {
    const { db, writes } = agentDb();
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/call?") && Number(new URLSearchParams(path.split("?")[1]).get("offset")) > 0) return { calls: [] };
      if (path.startsWith("/call?")) return {
        calls: [call(2, "2026-12-14T11:00:00Z"), call(1, "2026-12-14T09:00:00Z"), call(0, "2026-12-14T06:59:59Z")],
        total: 2,
      };
      if (path.startsWith("/batch?")) return { items: [] };
      throw new Error(`Unexpected fetch: ${path}`);
    });
    const state: RayaAgentState = {
      agent_id: agent.agent_id,
      name: agent.name,
      program: agent.program,
      last_call_at: "2026-12-14T10:00:00.000Z",
      synced_at: "2026-12-14T10:01:00.000Z",
      raya_total: 1,
      total_at: "2026-12-14T10:01:00.000Z",
      resume_offset: 0,
    };
    const result = await syncRayaAgent(db, agent, state, { full: false, deadline: Date.now() + 10_000 });
    const callWrite = writes.find((write) => write.table === "raya_calls");
    expect(callWrite?.value).toHaveLength(2);
    expect(result).toMatchObject({ complete: true, calls: 2, error: null });
    expect(writes.find((write) => write.table === "raya_agents")?.value).toMatchObject({
      last_call_at: "2026-12-14T11:00:00.000Z",
      resume_offset: 0,
      raya_total: 2,
    });
  });

  it("records a detail 404, stores the rest of the page, and completes the watermark pass", async () => {
    const { db, writes } = agentDb();
    const offsets: string[] = [];
    const firstPage = Array.from({ length: 100 }, (_, index) => call(
      index + 1,
      `2026-12-14T${index === 0 ? "11" : "10"}:00:00Z`,
      index < 3 ? "Completed" : "Unanswered",
    ));
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/call?")) {
        const offset = new URLSearchParams(path.split("?")[1]).get("offset") ?? "";
        offsets.push(offset);
        if (offset === "0") return { calls: firstPage, total: 101 };
        if (offset === "100") return { calls: [call(101, "2026-12-14T09:00:00Z")], total: 101 };
        if (offset === "101") return { calls: [], total: 101 };
      }
      if (path === "/call/uuid-2") {
        throw new RayaApiError(404, { message: "Not found" }, "Raya API 404: Not found");
      }
      if (path.startsWith("/call/uuid-")) {
        return { call_transcript: [{ role: "agent", text: "Hello" }], call_output: { call_engaged: true } };
      }
      if (path.startsWith("/batch?")) return { items: [] };
      throw new Error(`Unexpected fetch: ${path}`);
    });

    const result = await syncRayaAgent(db, agent, undefined, {
      full: false,
      deadline: Date.now() + 10_000,
    });

    expect(result).toMatchObject({ complete: true, calls: 101, error: null });
    expect(offsets).toEqual(["0", "100", "101"]);
    const pageWrites = writes.filter((write) => write.table === "raya_calls");
    expect(pageWrites[0]?.value).toHaveLength(100);
    expect(pageWrites[1]?.value).toHaveLength(1);
    const storedDetails = writes.filter((write) => write.table === "raya_call_details")
      .map((write) => (write.value as { call_id: string }).call_id);
    expect(storedDetails).toHaveLength(2);
    expect(storedDetails).toEqual(expect.arrayContaining(["1", "3"]));
    expect(storedDetails).not.toContain("2");
    expect(writes.find((write) => write.table === "rpc:record_raya_call_detail_failure")?.value)
      .toMatchObject({ _call_id: "2", _error: "Raya API 404: Not found" });
    expect(writes.find((write) => write.table === "raya_agents")?.value).toMatchObject({
      last_call_at: "2026-12-14T11:00:00.000Z",
      resume_offset: 0,
      raya_total: 101,
    });
  });

  it("stops the pass on a detail 5xx without recording a per-call failure", async () => {
    const { db, writes } = agentDb();
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/call?")) {
        const offset = new URLSearchParams(path.split("?")[1]).get("offset") ?? "";
        return offset === "0"
          ? { calls: [call(1, "2026-12-14T11:00:00Z", "Completed"), call(2, "2026-12-14T10:00:00Z", "Completed")], total: 2 }
          : { calls: [], total: 2 };
      }
      if (path === "/call/uuid-1") throw new RayaApiError(503, { message: "Unavailable" }, "Raya API 503: Unavailable");
      if (path.startsWith("/call/uuid-")) return { call_transcript: [], call_output: { call_engaged: true } };
      if (path.startsWith("/batch?")) return { items: [] };
      throw new Error(`Unexpected fetch: ${path}`);
    });
    // A Raya outage must not burn the capped per-call retries; the next run retries the page.
    const result = await syncRayaAgent(db, agent, undefined, { full: false, deadline: Date.now() + 10_000 });
    expect(result.complete).toBe(false);
    expect(writes.find((write) => write.table === "rpc:record_raya_call_detail_failure")).toBeUndefined();
  });

  it("stops the batch refresh on a repeated full page", async () => {
    const { db } = agentDb();
    const fullPage = Array.from({ length: 100 }, (_, index) => ({ id: `batch-${index}`, status: "completed" }));
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/call?")) return { calls: [], total: 0 };
      if (path.startsWith("/batch?")) return { batches: fullPage };
      throw new Error(`Unexpected fetch: ${path}`);
    });
    const result = await syncRayaAgent(db, agent, undefined, { full: false, deadline: Date.now() + 10_000 });
    expect(result).toMatchObject({ batches: 200, complete: true, error: null });
    expect(mocks.fetch.mock.calls.filter(([path]) => String(path).startsWith("/batch?"))).toHaveLength(2);
  });

  it("derives detail fields and stages without changing transcript tool messages", async () => {
    const { db, writes } = agentDb();
    const transcript = [
      { role: "user", content: "I want to apply" },
      { role: "assistant", content: "First", tool_calls: [{ id: "call-1", function: { name: "apply_job", arguments: "{\"job_id\":\"job-1\"}" } }] },
      { role: "tool", tool_call_id: "call-1", content: "submitted" },
      { role: "assistant", content: "Second" },
      { role: "assistant", content: "Third" },
    ];
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/call?") && Number(new URLSearchParams(path.split("?")[1]).get("offset")) > 0) return { calls: [] };
      if (path.startsWith("/call?")) return { calls: [{ ...call(5, "2026-12-14T11:00:00Z", "Completed"), call_duration: 90 }], total: 1 };
      if (path === "/call/uuid-5") return {
        call_transcript: transcript,
        call_output: { call_engaged: "Yes", applied_to_job: "No", applications_count: 2, drop_reason: "Not interested", jobs_shown: true, pin_code: "560001", seeker_name: "Private", callback_requested: "2026-12-20 09:15" },
      };
      if (path.startsWith("/batch?")) return { items: [] };
      throw new Error(`Unexpected fetch: ${path}`);
    });
    const result = await syncRayaAgent(db, agent, undefined, { full: false, deadline: Date.now() + 10_000 });
    expect(result.complete).toBe(true);
    const detailWrite = writes.find((write) => write.table === "raya_call_details")?.value as { transcript: unknown; outputs: Record<string, unknown> };
    expect(detailWrite.transcript).toBe(transcript);
    expect(detailWrite.transcript).toEqual(transcript);
    expect(detailWrite.outputs).toMatchObject({ seeker_name: "Private", pin_code: "560001" });
    expect(writes.find((write) => write.table === "raya_calls:update")?.value).toMatchObject({
      fields: { call_engaged: "Yes", applied_to_job: "No", applications_count: "2", drop_reason: "Not interested", jobs_shown: "Yes", loc_pin: "Yes" },
      engaged: true, applied: false, applications: 2, drop_reason: "Not interested",
      end_stage: "talk",
      callback_at: "2026-12-20T03:45:00.000Z",
      callback_asked: true,
    });
    const listWrite = writes.find((write) => write.table === "raya_calls")?.value as Array<Record<string, unknown>>;
    expect(listWrite[0]).not.toHaveProperty("end_stage");
  });

  it("marks only the configured agent names retired while continuing to sync them", async () => {
    const { db, writes } = agentDb();
    const retired = { ...agent, name: RETIRED_AGENT_NAMES[0] };
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/call?") && Number(new URLSearchParams(path.split("?")[1]).get("offset")) > 0) return { calls: [] };
      if (path.startsWith("/call?")) return { calls: [], total: 0 };
      if (path.startsWith("/batch?")) return { items: [] };
      throw new Error(`Unexpected fetch: ${path}`);
    });
    const result = await syncRayaAgent(db, retired, undefined, { full: false, deadline: Date.now() + 10_000 });
    expect(result.complete).toBe(true);
    expect(writes.find((write) => write.table === "raya_agents")?.value).toMatchObject({ active: false });
  });

  it("saves the next offset and preserves the watermark when time runs out", async () => {
    const { db, writes } = agentDb();
    let time = 0;
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/call?")) {
        time = 100;
        return { calls: Array.from({ length: 100 }, (_, index) => call(index + 1, "2026-12-14T11:00:00Z")), total: 200 };
      }
      throw new Error(`Unexpected fetch: ${path}`);
    });
    const state: RayaAgentState = {
      agent_id: agent.agent_id,
      name: agent.name,
      program: agent.program,
      last_call_at: "2026-12-14T10:00:00.000Z",
      synced_at: "2026-12-14T10:01:00.000Z",
      raya_total: 200,
      total_at: "2026-12-14T10:01:00.000Z",
      resume_offset: 40,
    };
    const result = await syncRayaAgent(db, agent, state, { full: true, deadline: 50, now: () => time });
    expect(result.complete).toBe(false);
    expect(result.error).toContain("Time budget");
    expect(writes.find((write) => write.table === "raya_agents")?.value).toMatchObject({
      last_call_at: "2026-12-14T10:00:00.000Z",
      synced_at: "2026-12-14T10:01:00.000Z",
      resume_offset: 140,
    });
  });
});

describe("run lock and hook secret", () => {
  it("marks stale runs interrupted and treats the unique running-row conflict as locked", async () => {
    const updates: unknown[] = [];
    const db = { from: () => ({
      update: (value: unknown) => ({ eq: () => ({ lt: () => {
        updates.push(value);
        return Promise.resolve({ error: null });
      } }) }),
      insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: null, error: { code: "23505", message: "duplicate" } }) }) }),
    }) } as unknown as SupabaseClient;
    await expect(claimRayaRun(db, "cron", "2026-12-14T12:00:00.000Z", Date.parse("2026-12-14T12:00:00Z"))).resolves.toBeNull();
    expect(updates[0]).toMatchObject({ status: "failed", error: "Interrupted" });
  });

  it("refuses an unset secret, rejects a wrong header, and accepts the exact secret", async () => {
    vi.stubEnv("RAYA_SYNC_SECRET", "");
    const none = async () => null;
    const unset = await rayaSyncSecretRejection(new Request("https://example.com", { method: "POST" }), none);
    expect(unset?.status).toBe(503);
    vi.stubEnv("RAYA_SYNC_SECRET", "expected-secret");
    const wrong = await rayaSyncSecretRejection(new Request("https://example.com", { method: "POST", headers: { "x-sync-secret": "wrong" } }), none);
    expect(wrong?.status).toBe(401);
    expect(await rayaSyncSecretRejection(new Request("https://example.com", { method: "POST", headers: { "x-sync-secret": "expected-secret" } }), none)).toBeNull();
  });
});

describe("audit sync regressions", () => {
  it.each([false, "false", "0", "no", "no.", "not requested", "none"])("callback %s is false", (value) => {
    expect(callbackAsked(value)).toBe(false);
  });
  it.each([true, "yes", "y", "1", "2026-12-20 09:15"])("callback %s is true", (value) => {
    expect(callbackAsked(value)).toBe(true);
  });
  it.each(["maybe", "not sure", "invalid date", "NA"])("callback %s stays unknown", (value) => {
    expect(callbackAsked(value)).toBeNull();
  });
  it("preserves detail columns when a list row has no outputs", async () => {
    const { db, writes } = agentDb();
    mocks.fetch.mockImplementation(async (path: string) => path.startsWith("/call?") && Number(new URLSearchParams(path.split("?")[1]).get("offset")) === 0 ? { calls: [
      { id: 1, call_start_time: "2026-12-14T11:00:00Z", outcome: "Unanswered" },
      { ...call(2, "2026-12-14T11:00:00Z"), call_output: { call_engaged: true } },
    ] } : { items: [] });
    await syncRayaAgent(db, agent, undefined, { full: false, deadline: Date.now() + 10_000 });
    const listWrites = writes.filter((write) => write.table === "raya_calls");
    expect(listWrites).toHaveLength(2);
    const rows = listWrites.flatMap((write) => write.value as Array<Record<string, unknown>>);
    const lean = rows.find((row) => row.call_id === "1");
    for (const key of ["fields", "callback_at", "callback_asked", "recording_url", "engaged", "applied", "applications", "drop_reason", "end_stage"]) expect(lean).not.toHaveProperty(key);
    expect(rows.find((row) => row.call_id === "2")).toMatchObject({ engaged: true });
  });
  it("rejects malformed 200 lists without completing the pass", async () => {
    const { db, writes } = agentDb();
    mocks.fetch.mockResolvedValue({ unexpected: [] });
    const result = await syncRayaAgent(db, agent, undefined, { full: false, deadline: Date.now() + 10_000 });
    expect(result.complete).toBe(false);
    expect(result.error).toContain("without an array");
    expect(writes.find((write) => write.table === "raya_agents")?.value).not.toHaveProperty("synced_at", expect.any(String));
  });
  it("a backfill uses the same running slot and run-budget-plus-two-minute expiry", async () => {
    const lt = vi.fn().mockResolvedValue({ error: null });
    const insert = vi.fn(() => ({ select: () => ({ single: async () => ({ error: { code: "23505" } }) }) }));
    const db = { from: () => ({ update: () => ({ eq: () => ({ lt }) }), insert }) } as unknown as SupabaseClient;
    const now = Date.parse("2026-12-14T12:00:00Z");
    await expect(claimRayaRun(db, "backfill", new Date(now).toISOString(), now, 25_000)).resolves.toBeNull();
    expect(lt).toHaveBeenCalledWith("started_at", "2026-12-14T11:57:35.000Z");
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ trigger: "backfill", status: "running" }));
  });
});

it("does not finish a nonempty short page even when the source total claims completion", async () => {
  const { db } = agentDb();
  const offsets: string[] = [];
  mocks.fetch.mockImplementation(async (path: string) => {
    if (path.startsWith("/batch?")) return { items: [] };
    const offset = new URLSearchParams(path.split("?")[1]).get("offset") ?? "";
    offsets.push(offset);
    return offset === "0" ? { calls: [call(1, "2026-12-14T11:00:00Z")], total: 1 }
      : offset === "1" ? { calls: [call(2, "2026-12-14T11:00:00Z")], total: 1 } : { calls: [] };
  });
  const result = await syncRayaAgent(db, agent, undefined, { full: false, deadline: Date.now() + 10_000 });
  expect(offsets).toEqual(["0", "1", "2"]);
  expect(result).toMatchObject({ calls: 2, complete: true });
});
