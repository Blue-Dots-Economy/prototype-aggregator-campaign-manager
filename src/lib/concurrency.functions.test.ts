import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ raya: vi.fn(), agents: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("./raya-api", () => ({ rayaFetch: mocks.raya, delay: vi.fn() }));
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
    mocks.raya.mockRejectedValue(new Error("Raya unavailable"));
    expect(await getConcurrencyUsage({ data: {} })).toMatchObject({ available: null, partial: true });
  });

  it("pages beyond the first 100 batches", async () => {
    mocks.agents.mockResolvedValue({ data: [{ program: "kkb", agent_id: "agent-1", name: "Agent" }], error: null });
    mocks.raya
      .mockResolvedValueOnce({ items: Array.from({ length: 100 }, () => ({ status: "completed" })) })
      .mockResolvedValueOnce({ items: [{ id: "active-1", name: "Active", status: "running", concurrency: 4 }] });
    const result = await getConcurrencyUsage({ data: { cap: 20 } });
    expect(result).toMatchObject({ used: 4, available: 16, partial: false });
    expect(mocks.raya).toHaveBeenCalledTimes(2);
    expect(mocks.raya.mock.calls[1]?.[0]).toContain("page=2");
  });
});
