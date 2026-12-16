import { describe, expect, it } from "vitest";
import { loadAggregatePartsSeparately } from "./snapshot.functions";

// A fake Supabase client: each RPC returns its own name, the two tables return fixed rows.
function fakeClient(fail?: string) {
  const calls: string[] = [];
  const query = (result: unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq"]) q[m] = () => q;
    q.maybeSingle = async () => result;
    q.then = (res: (v: unknown) => void) => res(result);
    return q;
  };
  return {
    calls,
    rpc: async (name: string) => { calls.push(name); return name === fail ? { data: null, error: { message: "canceling statement due to statement timeout" } } : { data: { part: name }, error: null }; },
    from: (table: string) => table === "program_sync_state"
      ? query({ data: { last_synced_at: "2026-12-04T00:00:00Z", row_count: 7, status: "idle" }, error: null })
      : query({ count: 2, error: null }),
  };
}

describe("loadAggregatePartsSeparately", () => {
  const args = { _program: "kkb", _state: "all", _date_from: "2026-11-17", _date_to: "2026-12-16", _campaign_type: "all", _campaign: null, _channel: "all" };
  it("builds the same keys as get_program_aggregate_payload from the three parts", async () => {
    const c = fakeClient();
    const p = await loadAggregatePartsSeparately(c as never, "kkb", args);
    expect(c.calls.sort()).toEqual(["get_program_aggregates", "get_program_metric_groups", "get_program_metrics_raw"]);
    expect(p).toEqual({
      connectionCount: 2, lastSyncedAt: "2026-12-04T00:00:00Z", syncStatus: "idle", stateRowCount: 7,
      aggregates: { part: "get_program_aggregates" }, metricGroups: { part: "get_program_metric_groups" }, metrics: { part: "get_program_metrics_raw" },
    });
  });
  it("passes on a part's own error", async () => {
    await expect(loadAggregatePartsSeparately(fakeClient("get_program_metric_groups") as never, "kkb", args)).rejects.toThrow("statement timeout");
  });
});
