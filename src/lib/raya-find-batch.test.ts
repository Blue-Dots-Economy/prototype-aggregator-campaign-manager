import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ raya: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("./raya-api", () => ({ rayaFetch: mocks.raya, delay: vi.fn(), RayaApiError: class extends Error {} }));
vi.mock("./write-auth.server", () => ({ requireWriteAccess: vi.fn(async () => "admin@example.com") }));
import { rayaFindBatchByName } from "./raya.functions";

beforeEach(() => vi.clearAllMocks());

describe("ambiguous Raya create recovery", () => {
  it("finds one exact batch-name match beyond the first page", async () => {
    mocks.raya
      .mockResolvedValueOnce({ items: Array.from({ length: 100 }, () => ({ id: "other", name: "Other" })) })
      .mockResolvedValueOnce({ items: [{ id: "batch-1", batch_name: "Campaign", created_at: "2026-12-25T10:00:00Z" }] });
    const result = await rayaFindBatchByName({ data: { agentId: "agent-1", batchName: "Campaign" } });
    expect(result).toEqual({ complete: true, matches: [{ batchId: "batch-1", batchName: "Campaign", createdAt: "2026-12-25T10:00:00Z" }] });
    expect(mocks.raya.mock.calls[1]?.[0]).toContain("page=2");
  });

  it("returns every duplicate so the UI can block an unsafe retry", async () => {
    mocks.raya.mockResolvedValue({ items: [{ id: "one", name: "Campaign" }, { id: "two", name: "Campaign" }] });
    expect(await rayaFindBatchByName({ data: { agentId: "agent-1", batchName: "Campaign" } })).toMatchObject({ complete: true, matches: [{ batchId: "one" }, { batchId: "two" }] });
  });

  it("fails closed when Raya returns an unreadable batch list", async () => {
    mocks.raya.mockResolvedValue({ unexpected: true });
    await expect(rayaFindBatchByName({ data: { agentId: "agent-1", batchName: "Campaign" } })).rejects.toThrow("Could not verify");
  });
});
