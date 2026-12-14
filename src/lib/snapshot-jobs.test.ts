import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ upsert: vi.fn(), sheet: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerOnlyFn: (fn: unknown) => fn, createServerFn: () => { const b = { inputValidator: () => b, handler: (fn: unknown) => fn }; return b; } }));
vi.mock("./db.server", () => ({ usesSecondProject: () => false, sbForRead: () => ({ from: (table: string) => {
  const chain = { eq: () => chain, or: () => chain, order: () => chain,
    range: async () => ({ data: [], error: null }),
    select: async () => ({ data: [{ program: "dkb" }], error: null }),
    maybeSingle: async () => ({ data: null, error: null }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(resolve({ data: table === "sheet_connections" ? [{ id: "s", name: "sheet", sheet_id: "s", tab_name: "tab" }] : [], error: null })),
  };
  return { update: () => chain, select: () => chain, upsert: mocks.upsert };
} }) }));
vi.mock("./sheets.server", () => ({ readSheet: mocks.sheet, assertConfiguredSyncTab: () => {} }));
import { performSync } from "./snapshot.functions";
it("preserves structured job objects when snapshot sheet rows are upserted", async () => {
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "test");
  mocks.upsert.mockResolvedValue({ error: null });
  mocks.sheet.mockResolvedValueOnce({ headers: ["call_id", "jobs_recommended", "jobs_applied", "jobs_failed_to_apply"], rows: [["call1", '[{"job_id":"j1"}]', '[{"job_id":"j2"}]', '[{"job_id":"j3"}]']], effectiveTab: "tab" })
    .mockResolvedValue({ headers: [], rows: [], effectiveTab: "tab" });
  const result = await performSync("dkb");
  expect(result.ok).toBe(true);
  expect(mocks.upsert).toHaveBeenCalledWith([expect.objectContaining({ data: expect.objectContaining({ jobs_recommended: [{ job_id: "j1" }], jobs_applied: [{ job_id: "j2" }], jobs_failed_to_apply: [{ job_id: "j3" }] }) })], { onConflict: "program,call_id" });
  vi.unstubAllEnvs();
});
