import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), second: vi.fn(() => false) }));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: (fn: unknown) => fn,
  createServerFn: () => {
    const builder = { inputValidator: (_fn: unknown) => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("./blue-dots-auth.server", () => ({ campaignReadScope: async (d: unknown) => d }));
vi.mock("@/lib/db.server", () => ({ sbForRead: () => ({ rpc: mocks.rpc }), usesSecondProject: mocks.second }));

import { fetchFunnelDurations, fetchProgramAggregates } from "./snapshot.functions";

type Fn<T> = (a: { data: Record<string, unknown> }) => Promise<T>;
const aggregates = fetchProgramAggregates as unknown as Fn<{ hasSnapshot: boolean; totalRows: number; emptyReason?: string }>;
const durations = fetchFunnelDurations as unknown as Fn<Record<string, number>>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", "");
});

describe("aggregate payload gate", () => {
  it("shows a project's rows even without a program_sync_state row (KA project)", async () => {
    mocks.rpc.mockResolvedValue({ data: { stateRowCount: 0, connectionCount: 0, aggregates: { kpis: { total_rows: 12 } } }, error: null });
    const p = await aggregates({ data: { program: "kkb", state: "KA" } });
    expect(p.hasSnapshot).toBe(true);
    expect(p.totalRows).toBe(12);
  });
  it("stays empty when neither the sync state nor the payload has rows", async () => {
    mocks.rpc.mockResolvedValue({ data: { stateRowCount: 0, connectionCount: 0, aggregates: { kpis: { total_rows: 0 } } }, error: null });
    expect((await aggregates({ data: { program: "kkb" } })).emptyReason).toBe("no_connections");
  });
});

describe("fetchFunnelDurations", () => {
  it("passes on a failed main read instead of returning no durations", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(durations({ data: { program: "kkb" } })).rejects.toThrow("boom");
  });
});
