import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { morningSummary } from "./run.server";
import { pruneIssueRows } from "./scan.server";
for (const [kind, fn] of [["morning", morningSummary], ["prune", pruneIssueRows]] as const) it(`${kind} releases its claim when work fails and can retry`, async () => {
  const claims = new Set<string>(); const remove = vi.fn();
  const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "work failed" } });
  const db = { rpc, from: () => ({
    insert: ({ key }: { key: string }) => ({ select: async () => { if (claims.has(key)) return { data: [], error: { code: "23505" } }; claims.add(key); return { data: [{ key }], error: null }; } }),
    delete: () => ({ eq: async (_column: string, key: string) => { claims.delete(key); remove(key); return { error: null }; } }),
  }) } as unknown as SupabaseClient;
  await expect(fn(db, "2026-12-14")).rejects.toThrow("work failed");
  expect(remove).toHaveBeenCalledWith(`${kind}:2026-12-14`); expect(claims.size).toBe(0);
  await expect(fn(db, "2026-12-14")).rejects.toThrow("work failed"); expect(rpc).toHaveBeenCalledTimes(2);
});
