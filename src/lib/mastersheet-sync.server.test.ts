import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { performMastersheetSync } from "./mastersheet-sync.server";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));

describe("KKB master-sheet sync", () => {
  const rowUpsert = vi.fn().mockResolvedValue({ error: null });
  const stateUpsert = vi.fn().mockResolvedValue({ error: null });
  const range = vi.fn();
  const localFrom = vi.fn();
  const remoteFrom = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SUPABASE_URL", "https://local.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-local");
    vi.stubEnv("GZB_SUPABASE_URL", "https://gzb.example");
    vi.stubEnv("GZB_SUPABASE_SERVICE_ROLE_KEY", "test-gzb");
    vi.stubEnv("NEW_SUPABASE_URL", "https://ka.example");
    vi.stubEnv("NEW_SUPABASE_SERVICE_ROLE_KEY", "test-ka");
    localFrom.mockImplementation((table: string) => {
      if (table === "program_sync_state") return { upsert: stateUpsert };
      if (table === "call_rows") return {
        upsert: rowUpsert,
        select: () => ({ eq: vi.fn().mockResolvedValue({ count: 42 }) }),
      };
      throw new Error(`Unexpected local table ${table}`);
    });
    remoteFrom.mockImplementation((table: string) => {
      expect(table).toBe("kkb_mastersheet");
      return { select: () => ({ order: () => ({ range }) }) };
    });
    mocks.createClient.mockImplementation((url: string) => ({ from: url === "https://local.example" ? localFrom : remoteFrom }));
  });
  afterEach(() => vi.unstubAllEnvs());

  it("skips test rows and upserts only KKB rows without deleting", async () => {
    range.mockResolvedValue({ data: [{ id: 1, test_flag: "yes" }, { id: 2, jfc_campaign: "Ghaziabad", call_answered: "true", jobs_failed_to_apply: "job1|job2" }], error: null });
    const result = await performMastersheetSync({ source: "GZB" });
    expect(result).toMatchObject({ ok: true, total: 1, perSource: [{ source: "GZB", read: 2, upserted: 1, skippedTest: 1 }] });
    expect(rowUpsert).toHaveBeenCalledWith([expect.objectContaining({ program: "kkb", call_id: "GZB:2", connection_id: null, city_campaign: "Ghaziabad", tried_to_apply: true, call_answered: true })], { onConflict: "program,call_id" });
    expect(stateUpsert).toHaveBeenCalledWith(expect.objectContaining({ program: "kkb", row_count: 42, status: "ok" }));
  });

  it("reads both source projects and limits upserts to 500 rows", async () => {
    range.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, id) => ({ id })), error: null })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [{ id: 7 }], error: null });
    const result = await performMastersheetSync();
    expect(result.total).toBe(1001);
    expect(result.perSource.map((s) => s.source)).toEqual(["GZB", "KA"]);
    expect(rowUpsert.mock.calls.map(([rows]) => rows.length)).toEqual([500, 500, 1]);
    expect(range.mock.calls).toEqual([[0, 999], [1000, 1999], [0, 999]]);
    expect(rowUpsert.mock.calls[2]?.[0]).toEqual([expect.objectContaining({ call_id: "KA:7", program: "kkb" })]);
  });

  it("reports missing source credentials without attempting that source", async () => {
    vi.stubEnv("GZB_SUPABASE_SERVICE_ROLE_KEY", "");
    const result = await performMastersheetSync({ source: "GZB" });
    expect(result).toMatchObject({ ok: false, total: 0, perSource: [{ source: "GZB", error: "missing credentials" }] });
    expect(remoteFrom).not.toHaveBeenCalled();
    expect(stateUpsert).toHaveBeenCalledWith(expect.objectContaining({ status: "partial", last_error: "missing credentials" }));
  });
});