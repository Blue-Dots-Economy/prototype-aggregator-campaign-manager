import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ sheet: vi.fn(), upsert: vi.fn(async (_rows: unknown, _options?: unknown) => ({ error: null })), deleted: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerOnlyFn: (fn: unknown) => fn, createServerFn: () => {
  const b = { inputValidator: () => b, handler: (fn: unknown) => fn }; return b;
} }));
vi.mock("./sheets.server", () => ({ readSheet: mocks.sheet, assertConfiguredSyncTab: () => {} }));
vi.mock("@/lib/db.server", () => ({ usesSecondProject: () => false, sbForRead: () => ({ from: (table: string) => {
  let selection = "";
  const q = {
    upsert: mocks.upsert, update: () => q, delete: () => { mocks.deleted(); return q; },
    select: (s: string) => { selection = s; return q; }, eq: () => q, or: () => q, order: () => q, in: () => q,
    range: async () => ({ data: [], error: null }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({
      data: table === "sheet_connections" && selection ? [{ id: "c", name: "Calls", sheet_id: "sheet", tab_name: "Calls", channel: "outbound" }]
        : table === "program_sync_state" ? [{ program: "dkb" }] : [], count: 2, error: null,
    }).then(resolve),
  }; return q;
} }) }));
import { performSync } from "./snapshot.functions";
afterEach(() => vi.unstubAllEnvs());
it("reads past short Sheets pages until an empty page before reconciliation", async () => {
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "test-only");
  mocks.sheet.mockResolvedValueOnce({ headers: ["call_id"], rows: [["early"]], effectiveTab: "Calls" })
    .mockResolvedValueOnce({ headers: ["call_id"], rows: [["later"]], effectiveTab: "Calls" })
    .mockResolvedValueOnce({ headers: ["call_id"], rows: [], effectiveTab: "Calls" });
  await expect(performSync("dkb")).resolves.toMatchObject({ ok: true, rowCount: 2 });
  expect(mocks.sheet.mock.calls.map((c) => c[2])).toEqual([2, 10002, 20002]);
  expect(mocks.upsert.mock.calls.flatMap((c) => Array.isArray(c[0]) ? c[0] : []).map((r: { call_id: string }) => r.call_id)).toEqual(["early", "later"]);
  expect(mocks.deleted).not.toHaveBeenCalled();
});
