import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RayaApiError } from "./raya-api";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("./raya-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./raya-api")>();
  return { ...actual, rayaFetch: mocks.fetch };
});

import {
  claimRayaRun,
  istDayHour,
  mapRayaCall,
  phoneKey,
  rayaSyncSecretRejection,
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
      end_stage: "apply",
    });
    const unreported = mapRayaCall(call(43, "2026-12-14T20:00:00Z"), agent, "2026-12-14T21:00:00.000Z");
    expect(unreported).toMatchObject({ connected: false, engaged: null, applied: null, applications: 0 });
  });
});

describe("watermark and resume", () => {
  it("stops at the old watermark and advances only to the newest stored call", async () => {
    const { db, writes } = agentDb();
    mocks.fetch.mockImplementation(async (path: string) => {
      if (path.startsWith("/call?")) return {
        calls: [call(2, "2026-12-14T11:00:00Z"), call(1, "2026-12-14T09:00:00Z")],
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
    expect(callWrite?.value).toHaveLength(1);
    expect(result).toMatchObject({ complete: true, calls: 1, error: null });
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
    expect(offsets).toEqual(["0", "100"]);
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
    const unset = rayaSyncSecretRejection(new Request("https://example.com", { method: "POST" }));
    expect(unset?.status).toBe(503);
    vi.stubEnv("RAYA_SYNC_SECRET", "expected-secret");
    const wrong = rayaSyncSecretRejection(new Request("https://example.com", { method: "POST", headers: { "x-sync-secret": "wrong" } }));
    expect(wrong?.status).toBe(401);
    expect(rayaSyncSecretRejection(new Request("https://example.com", { method: "POST", headers: { "x-sync-secret": "expected-secret" } }))).toBeNull();
  });
});
