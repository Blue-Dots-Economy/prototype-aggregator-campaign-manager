import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ eq: vi.fn(), update: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (d: unknown) => d;
    const builder = {
      inputValidator: (v: (d: unknown) => unknown) => { validate = v; return builder; },
      handler: (fn: (a: { data: unknown }) => unknown) => async (a: { data: unknown }) => fn({ data: validate(a.data) }),
    };
    return builder;
  },
}));
vi.mock("./write-auth.server", () => ({ requireAdmin: vi.fn(async () => "admin@example.com"), requireWriteAccess: vi.fn(async () => "jfc@example.com") }));
vi.mock("@/lib/db.server", () => ({
  sbForAuth: () => ({ from: () => ({ update: mocks.update }) }),
}));

import { setCampaignRequestStatus, submitCampaignRequest } from "./campaign-requests.functions";

describe("campaign request status transitions", () => {
  it("updates only a pending request so it cannot be approved twice", async () => {
    const pending = vi.fn(async () => ({ error: null }));
    const id = vi.fn(() => ({ eq: pending }));
    mocks.update.mockReturnValue({ eq: id });
    await setCampaignRequestStatus({ data: { id: "request-1", status: "approved" } });
    expect(id).toHaveBeenCalledWith("id", "request-1");
    expect(pending).toHaveBeenCalledWith("status", "pending");
  });
});

describe("campaign request submission limits", () => {
  const base = { program: "kkb", agent_id: "a", batch_name: "b", contacts: [{ phone: "1" }], concurrency: 5, max_retries: 2, retry_after_hrs: 4 };
  it.each([
    [{ program: "zz" }, "program"],
    [{ concurrency: 21 }, "Concurrency"],
    [{ concurrency: 0 }, "Concurrency"],
    [{ max_retries: 11 }, "retries"],
    [{ retry_after_hrs: 169 }, "Retry after"],
    [{ contacts: Array.from({ length: 20001 }, () => ({})) }, "at most"],
  ])("rejects %o before writing", async (patch, msg) => {
    await expect(submitCampaignRequest({ data: { request: { ...base, ...patch } } } as never)).rejects.toThrow(msg);
  });
});
