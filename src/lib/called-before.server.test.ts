import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));

import { findCalledBefore } from "./called-before.server";

/** A chainable query whose .range(from, to) slices `rows`; every other builder call returns itself. */
function table(rows: Array<Record<string, unknown>>, filter: (r: Record<string, unknown>, ins: Map<string, unknown[]>) => boolean = () => true) {
  const ins = new Map<string, unknown[]>();
  const q: Record<string, unknown> = {};
  for (const k of ["select", "gte", "order"]) q[k] = () => q;
  q.in = (col: string, vals: unknown[]) => { ins.set(col, vals); return q; };
  q.range = async (from: number, to: number) => ({ data: rows.filter((r) => filter(r, ins)).slice(from, to + 1), error: null });
  return q;
}

describe("findCalledBefore", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("pages past 1,000 recent batches so a phone in a later batch is still found", async () => {
    vi.stubEnv("SUPABASE_URL", "https://x.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "k");
    const batches = Array.from({ length: 1500 }, (_, i) => ({ batch_id: `b${i}`, created_at: `2026-12-2${i < 1000 ? 0 : 1}T00:00:00Z` }));
    const inputs = [{ batch_id: "b1400", normalized_phone: "9999999999" }];
    mocks.createClient.mockReturnValue({
      from: (name: string) => name === "launched_batches"
        ? table(batches)
        : table(inputs, (r, ins) => (ins.get("batch_id") ?? []).includes(r.batch_id) && (ins.get("normalized_phone") ?? []).includes(r.normalized_phone)),
    });
    const res = await findCalledBefore(["9999999999"], 7, new Date("2026-12-22T00:00:00Z"));
    expect(res).toEqual([{ phone: "9999999999", batchId: "b1400", at: "2026-12-21T00:00:00Z" }]);
  });
});
