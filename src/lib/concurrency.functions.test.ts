import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ list: vi.fn(), agents: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("./raya-api", () => ({ listAllAgentBatches: mocks.list, delay: vi.fn() }));
vi.mock("./write-auth.server", () => ({ requireSessionRead: vi.fn(async () => "reader@example.com") }));
vi.mock("@/lib/db.server", () => ({
  sbFor: () => ({ from: () => ({ select: mocks.agents }) }),
}));

import { getConcurrencyUsage } from "./concurrency.functions";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RAYA_API_KEY", "test-key");
  mocks.agents.mockResolvedValue({ data: [], error: null });
});

describe("concurrency usage fail-closed behavior", () => {
  it("returns unknown availability when the API key is missing", async () => {
    vi.stubEnv("RAYA_API_KEY", "");
    expect(await getConcurrencyUsage({ data: { cap: 20 } })).toMatchObject({ available: null, partial: true });
  });

  it("returns unknown availability when agent discovery fails", async () => {
    mocks.agents.mockResolvedValue({ data: null, error: { message: "database unavailable" } });
    expect(await getConcurrencyUsage({ data: {} })).toMatchObject({ available: null, partial: true, error: "database unavailable" });
  });

  it("marks usage partial instead of skipping a failed agent", async () => {
    mocks.agents.mockResolvedValue({ data: [{ program: "kkb", agent_id: "agent-1", name: "Agent" }], error: null });
    mocks.list.mockRejectedValue(new Error("Raya unavailable"));
    expect(await getConcurrencyUsage({ data: {} })).toMatchObject({ available: null, partial: true });
  });

  it("reads every page of an agent's batches and counts stopping batches", async () => {
    mocks.agents.mockResolvedValue({ data: [{ program: "kkb", agent_id: "agent-1", name: "Agent" }], error: null });
    mocks.list.mockResolvedValue([
      { status: "completed", concurrency: 9 },
      { id: "active-1", name: "Active", status: "running", concurrency: 4 },
      { id: "stop-1", name: "Stopping", status: "stopping", concurrency: 2 },
    ]);
    const result = await getConcurrencyUsage({ data: { cap: 20 } });
    expect(result).toMatchObject({ used: 6, available: 14, partial: false });
    expect(mocks.list).toHaveBeenCalledWith("agent-1", 100, 20);
  });

  it("marks usage partial when the page cap is hit", async () => {
    mocks.agents.mockResolvedValue({ data: [{ program: "kkb", agent_id: "agent-1", name: "Agent" }], error: null });
    mocks.list.mockResolvedValue(Array.from({ length: 2000 }, () => ({ status: "completed" })));
    expect(await getConcurrencyUsage({ data: { cap: 20, fresh: true } })).toMatchObject({ available: null, partial: true });
  });

  it("shares a good read for 30 s unless fresh is asked, and counts a twice-saved agent once", async () => {
    mocks.agents.mockResolvedValue({ data: [
      { program: "kkb", agent_id: "agent-1", name: "Agent" },
      { program: "dkb", agent_id: "agent-1", name: "Agent" },
    ], error: null });
    mocks.list.mockResolvedValue([{ id: "active-1", status: "running", concurrency: 4 }]);
    expect(await getConcurrencyUsage({ data: { cap: 7 } })).toMatchObject({ used: 4, available: 3 });
    expect(await getConcurrencyUsage({ data: { cap: 7 } })).toMatchObject({ used: 4 });
    expect(mocks.list).toHaveBeenCalledTimes(1);
    await getConcurrencyUsage({ data: { cap: 7, fresh: true } });
    expect(mocks.list).toHaveBeenCalledTimes(2);
  });
});
