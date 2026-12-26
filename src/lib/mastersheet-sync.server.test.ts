import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { performMastersheetSync } from "./mastersheet-sync.server";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));

describe("KKB master-sheet sync", () => {
  const rowUpsert = vi.fn();
  const rowDeleteIn = vi.fn();
  const rowDeleteEq = vi.fn();
  const stateUpsert = vi.fn();
  const cursorUpsert = vi.fn();
  const limit = vi.fn();
  const range = vi.fn();
  const gt = vi.fn();
  const gte = vi.fn();
  const select = vi.fn();
  const localFrom = vi.fn();
  const remoteFrom = vi.fn();
  const cursors = new Map<string, { last_id: string; done: boolean }>();

  beforeEach(() => {
    vi.resetAllMocks();
    cursors.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T05:09:00Z"));
    vi.stubEnv("SUPABASE_URL", "https://local.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-local");
    vi.stubEnv("GZB_SUPABASE_URL", "https://gzb.example");
    vi.stubEnv("GZB_SUPABASE_SERVICE_ROLE_KEY", "test-gzb");
    vi.stubEnv("KA_SUPABASE_URL", "https://ka.example");
    vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", "test-ka");
    rowUpsert.mockResolvedValue({ error: null });
    rowDeleteIn.mockResolvedValue({ error: null });
    stateUpsert.mockResolvedValue({ error: null });
    cursorUpsert.mockImplementation(async (row, opts) => {
      if (!opts.ignoreDuplicates || !cursors.has(row.source)) {
        cursors.set(row.source, { last_id: row.last_id ?? "", done: row.done ?? false });
      }
      return { error: null };
    });
    localFrom.mockImplementation((table: string) => {
      if (table === "kkb_sync_cursor") return {
        upsert: cursorUpsert,
        select: () => ({ eq: (_column: string, source: string) => ({ single: async () => ({ data: cursors.get(source), error: null }) }) }),
      };
      if (table === "program_sync_state") return { upsert: stateUpsert };
      if (table === "call_rows") return {
        upsert: rowUpsert,
        delete: () => ({ eq: (...args: unknown[]) => { rowDeleteEq(...args); return { in: rowDeleteIn }; } }),
        select: () => ({ eq: vi.fn().mockResolvedValue({ count: 42 }) }),
      };
      throw new Error(`Unexpected local table ${table}`);
    });
    const query = { gt, gte, order: vi.fn(), limit, range };
    gt.mockReturnValue(query);
    gte.mockReturnValue(query);
    query.order.mockReturnValue(query);
    select.mockReturnValue(query);
    remoteFrom.mockImplementation((table: string) => {
      expect(table).toBe("kkb_mastersheet");
      return { select };
    });
    mocks.createClient.mockImplementation((url: string) => ({ from: url === "https://local.example" ? localFrom : remoteFrom }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

  it("skips test rows and upserts only KKB rows without deleting", async () => {
    limit.mockResolvedValue({ data: [{ id: 1, test_flag: "yes" }, { id: 2, jfc_campaign: "Ghaziabad", call_answered: "true", jobs_failed_to_apply: "job1|job2" }], error: null });
    const result = await performMastersheetSync({ source: "GZB" });
    expect(result).toMatchObject({ ok: true, total: 1, perSource: [{ source: "GZB", read: 2, upserted: 1, skippedTest: 1, mode: "backfill", done: true }] });
    expect(rowUpsert).toHaveBeenCalledWith([expect.objectContaining({ program: "kkb", call_id: "GZB:2", connection_id: null, city_campaign: "Ghaziabad", tried_to_apply: true, call_answered: true })], { onConflict: "program,call_id" });
    expect(stateUpsert).toHaveBeenCalledWith(expect.objectContaining({ program: "kkb", row_count: 42, status: "ok" }));
  });

  it("deletes the old fallback-key row only for records now keyed by raya_call_id", async () => {
    limit.mockResolvedValue({ data: [
      { id: 7, call_id: "", raya_call_id: "raya-7" },
      { id: 8, call_id: "call-8", raya_call_id: "raya-8" },
      { id: 9, call_id: "", raya_call_id: "" },
    ], error: null });
    await performMastersheetSync({ source: "GZB" });
    expect(rowUpsert.mock.calls[0]?.[0].map((r: { call_id: string }) => r.call_id)).toEqual(["raya-7", "call-8", "GZB:9"]);
    expect(rowDeleteEq).toHaveBeenCalledWith("program", "kkb");
    expect(rowDeleteIn).toHaveBeenCalledTimes(1);
    expect(rowDeleteIn).toHaveBeenCalledWith("call_id", ["GZB:7"]);
  });

  it("preserves structured job arrays and nullable intent scores", async () => {
    const job = { job_id: "j1", role: "Mechanic" };
    limit.mockResolvedValue({ data: [
      { id: 1, jobs_recommended: [job], jobs_applied: JSON.stringify([job]), intent_score: null },
      { id: 2, jobs_failed_to_apply: [job], intent_score: " " },
      { id: 3, intent_score: 0 },
    ], error: null });
    await performMastersheetSync({ source: "KA" });
    expect(rowUpsert.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({ intent_score: null, data: expect.objectContaining({ jobs_recommended: [job], jobs_applied: [job] }) }),
      expect.objectContaining({ intent_score: null, data: expect.objectContaining({ jobs_failed_to_apply: [job] }) }),
      expect.objectContaining({ intent_score: 0 }),
    ]);
  });

  it("stores a blank call duration as null and keeps a real 0", async () => {
    limit.mockResolvedValue({ data: [
      { id: 1, call_duration_seconds: null },
      { id: 2, call_duration_seconds: " " },
      { id: 3, call_duration_seconds: 0 },
      { id: 4, call_duration_seconds: "1,200" },
    ], error: null });
    await performMastersheetSync({ source: "KA" });
    const rows = rowUpsert.mock.calls[0]?.[0] as Array<{ call_duration_seconds: number | null; data: { call_duration_seconds: number | null } }>;
    expect(rows.map((r) => r.call_duration_seconds)).toEqual([null, null, 0, 1200]);
    expect(rows.map((r) => r.data.call_duration_seconds)).toEqual([null, null, 0, 1200]);
  });

  it("retries without an optional column the source sheet lacks", async () => {
    limit
      .mockResolvedValueOnce({ data: null, error: { message: "column kkb_mastersheet.primary_topic does not exist" } })
      .mockResolvedValue({ data: [{ id: 1, call_id: "c1" }], error: null });
    const result = await performMastersheetSync({ source: "KA" });
    expect(select.mock.calls[1]?.[0]).not.toContain("primary_topic");
    expect(select.mock.calls[1]?.[0]).toContain("user_intent");
    expect(result.perSource[0]?.error).toBeUndefined();
    expect(rowUpsert).toHaveBeenCalled();
  });

  it("still fails on a missing required column", async () => {
    limit.mockResolvedValue({ data: null, error: { message: "column kkb_mastersheet.call_id does not exist" } });
    const result = await performMastersheetSync({ source: "KA" });
    expect(result.perSource[0]?.error).toBe("column kkb_mastersheet.call_id does not exist");
  });

  it("pulls the explicit lean columns and leaves transcript fields empty", async () => {
    limit.mockResolvedValue({ data: [{ id: 1 }], error: null });
    await performMastersheetSync({ source: "GZB" });
    expect(select).toHaveBeenCalledWith("id,jfc_campaign,bot_language,test_flag,phone_number,phone,name,seeker_name,call_duration_seconds,call_outcome,drop_reasom,call_answered,call_engaged,jobs_shown,applied_to_job,applications_count,intent_score,intent_score_reasoning,jobs_recommended,jobs_applied,jobs_failed_to_apply,campaign_day,call_id,raya_call_id,campaign_date,channel,campaign_name,primary_topic,user_intent");
    expect(rowUpsert.mock.calls[0]?.[0]).toEqual([expect.objectContaining({ data: expect.objectContaining({ call_recording_url: "", final_summary: "", call_transcript: "", raw: { id: 1 } }) })]);
  });

  it("advances by id, stops at 40,000 rows, and resumes on the next run", async () => {
    cursors.set("GZB", { last_id: "20", done: false });
    limit.mockImplementation(async () => {
      const start = Number(cursors.get("GZB")?.last_id ?? "0");
      return { data: Array.from({ length: 1000 }, (_, i) => ({ id: start + i + 1 })), error: null };
    });
    const result = await performMastersheetSync({ source: "GZB" });
    expect(result).toMatchObject({ ok: true, total: 40000, perSource: [{ read: 40000, mode: "backfill", done: false }] });
    expect(limit).toHaveBeenCalledTimes(40);
    expect(limit).toHaveBeenCalledWith(1000);
    expect(gt).toHaveBeenNthCalledWith(1, "id", "20");
    expect(gt).toHaveBeenNthCalledWith(40, "id", "39020");
    expect(cursors.get("GZB")).toEqual({ last_id: "40020", done: false });
    expect(rowUpsert.mock.calls.every(([rows]) => rows.length <= 500)).toBe(true);
    limit.mockResolvedValue({ data: [{ id: 40021 }], error: null });
    await performMastersheetSync({ source: "GZB" });
    expect(gt).toHaveBeenLastCalledWith("id", "40020");
    expect(cursors.get("GZB")).toEqual({ last_id: "40021", done: true });
  });

  it("marks done on a short page, including test-only pages", async () => {
    limit.mockResolvedValue({ data: [{ id: 8, test_flag: true }], error: null });
    const result = await performMastersheetSync({ source: "GZB" });
    expect(cursors.get("GZB")).toEqual({ last_id: "8", done: true });
    expect(result.perSource[0]).toMatchObject({ read: 1, upserted: 0, skippedTest: 1, done: true });
  });

  it("marks an empty source done without sending an invalid empty id filter", async () => {
    limit.mockResolvedValue({ data: [], error: null });
    await performMastersheetSync({ source: "GZB" });
    expect(gt).not.toHaveBeenCalled();
    expect(cursors.get("GZB")).toEqual({ last_id: "", done: true });
  });

  it("uses the 21-day date window and offset pages for an already backfilled source", async () => {
    cursors.set("GZB", { last_id: "9999", done: true });
    range.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, id) => ({ id })), error: null })
      .mockResolvedValueOnce({ data: [{ id: 4 }], error: null });
    const result = await performMastersheetSync({ source: "GZB" });
    expect(result).toMatchObject({ total: 1001, perSource: [{ mode: "incremental", done: true }] });
    expect(gte).toHaveBeenCalledWith("campaign_date", "2026-11-12");
    expect(range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(gt).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
    expect(cursors.get("GZB")).toEqual({ last_id: "9999", done: true });
  });

  it("does not advance the cursor when a page upsert partially fails", async () => {
    cursors.set("GZB", { last_id: "20", done: false });
    limit.mockResolvedValue({ data: Array.from({ length: 1000 }, (_, i) => ({ id: i + 21 })), error: null });
    rowUpsert.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: "write failed" } });
    const result = await performMastersheetSync({ source: "GZB" });
    expect(result).toMatchObject({ ok: false, total: 500, perSource: [{ error: "write failed", done: false }] });
    expect(cursors.get("GZB")).toEqual({ last_id: "20", done: false });
    expect(cursorUpsert).toHaveBeenCalledTimes(1);
  });

  it("reports cursor-save failure and retries from the previous persisted id", async () => {
    cursors.set("GZB", { last_id: "20", done: false });
    limit.mockResolvedValue({ data: [{ id: 21 }], error: null });
    cursorUpsert.mockResolvedValue({ error: { message: "cursor save failed" } })
      .mockResolvedValueOnce({ error: null });
    const result = await performMastersheetSync({ source: "GZB" });
    expect(result).toMatchObject({ ok: false, perSource: [{ error: "cursor save failed", done: false }] });
    expect(cursors.get("GZB")).toEqual({ last_id: "20", done: false });
  });

  it("maintains independent source cursors and 500-row upsert batches", async () => {
    limit.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, id) => ({ id: id + 1 })), error: null })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [{ id: 7 }], error: null });
    const result = await performMastersheetSync();
    expect(result.total).toBe(1001);
    expect(result.perSource.map((s) => s.source)).toEqual(["GZB", "KA"]);
    expect(rowUpsert.mock.calls.map(([rows]) => rows.length)).toEqual([500, 500, 1]);
    expect(cursors.get("GZB")).toEqual({ last_id: "1000", done: true });
    expect(cursors.get("KA")).toEqual({ last_id: "7", done: true });
    expect(rowUpsert.mock.calls[2]?.[0]).toEqual([expect.objectContaining({ call_id: "KA:7", program: "kkb" })]);
  });

  it("reports missing source credentials without attempting that source or claiming freshness", async () => {
    vi.stubEnv("GZB_SUPABASE_SERVICE_ROLE_KEY", "");
    const result = await performMastersheetSync({ source: "GZB" });
    expect(result).toMatchObject({ ok: false, total: 0, lastSyncedAt: null, perSource: [{ source: "GZB", error: "missing credentials" }] });
    expect(remoteFrom).not.toHaveBeenCalled();
    expect(stateUpsert).toHaveBeenCalledWith(expect.objectContaining({ status: "partial", last_error: "missing credentials" }));
    expect(stateUpsert.mock.calls[0]?.[0]).not.toHaveProperty("last_synced_at");
  });

  it("uses raya_call_id when call_id is blank and records successful-source freshness", async () => {
    limit.mockResolvedValue({ data: [{ id: 9, call_id: "  ", raya_call_id: "raya-9" }], error: null });
    const result = await performMastersheetSync({ source: "GZB" });
    expect(rowUpsert).toHaveBeenCalledWith([expect.objectContaining({ call_id: "raya-9" })], { onConflict: "program,call_id" });
    expect(result.lastSyncedAt).toBe("2026-12-03T05:09:00.000Z");
    expect(stateUpsert).toHaveBeenCalledWith(expect.objectContaining({ last_synced_at: "2026-12-03T05:09:00.000Z" }));
  });
});
