import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ master: vi.fn(), claim: vi.fn(), upsert: vi.fn(async (_row: unknown, _opts?: unknown) => ({ error: null })) }));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: (fn: unknown) => fn,
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@/lib/db.server", () => ({
  usesSecondProject: () => false,
  sbForRead: () => ({
    from: () => ({
      upsert: mocks.upsert,
      select: () => {
        const q = { eq: () => q, maybeSingle: async () => ({ data: null, error: null }) };
        return q;
      },
      update: () => {
        const chain = {
          eq: () => chain,
          or: () => chain,
          select: mocks.claim,
          maybeSingle: async () => ({ data: null, error: null }),
        };
        return chain;
      },
    }),
  }),
}));
vi.mock("@/lib/mastersheet-sync.server", () => ({ performMastersheetSync: mocks.master }));
import { performSync } from "./snapshot.functions";

describe("KKB snapshot sync locking", () => {
  it("claims independently per request and lets the database refuse a concurrent run", async () => {
    let finish: ((value: unknown) => void) | undefined;
    mocks.claim.mockResolvedValueOnce({ data: [{ program: "kkb" }], error: null })
      .mockResolvedValueOnce({ data: [], error: null });
    mocks.master.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const first = performSync("kkb");
    await vi.waitFor(() => expect(mocks.master).toHaveBeenCalledTimes(1));
    await expect(performSync("kkb")).resolves.toMatchObject({ skipped: true });
    expect(mocks.claim).toHaveBeenCalledTimes(2);
    expect(mocks.master).toHaveBeenCalledTimes(1);
    finish?.({ ok: true, total: 0, lastSyncedAt: "2026-12-13T00:00:00Z", perSource: [] });
    await expect(first).resolves.toMatchObject({ ok: true });
  });

  it("does not invent a fresh timestamp when every source fails", async () => {
    mocks.claim.mockResolvedValue({ data: [{ program: "kkb" }], error: null });
    mocks.master.mockResolvedValue({
      ok: false, total: 0, lastSyncedAt: null,
      perSource: [{ source: "GZB", error: "source unavailable" }],
    });
    await expect(performSync("kkb")).resolves.toMatchObject({ ok: false, lastSyncedAt: null });
  });

  it("releases the claim and records the error when the mastersheet sync throws", async () => {
    mocks.claim.mockResolvedValue({ data: [{ program: "kkb" }], error: null });
    mocks.master.mockRejectedValue(new Error("source exploded"));
    mocks.upsert.mockClear();
    await expect(performSync("kkb")).rejects.toThrow("source exploded");
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ program: "kkb", status: "error", last_error: "source exploded" }));
  });
});
