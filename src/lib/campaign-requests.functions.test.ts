import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ eq: vi.fn(), update: vi.fn(), select: vi.fn(), email: "admin@example.com", requireAdmin: vi.fn(async () => "admin@example.com"), requireSessionRead: vi.fn(async () => "x") }));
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
vi.mock("./write-auth.server", () => ({
  requireAdmin: mocks.requireAdmin,
  requireWriteAccess: vi.fn(async () => "jfc@example.com"),
  requireSessionRead: mocks.requireSessionRead,
  verifySessionEmail: vi.fn(async () => mocks.email),
}));
vi.mock("@/lib/db.server", () => ({
  sbForAuth: () => ({ from: () => ({ update: mocks.update, select: mocks.select }) }),
}));

import { listCampaignRequests, setCampaignRequestStatus, submitCampaignRequest } from "./campaign-requests.functions";

describe("listCampaignRequests", () => {
  const all = Array.from({ length: 2300 }, (_, i) => ({ id: `r${i}` }));
  function mockRows() {
    const q = { order: () => q, eq: () => q, range: async (from: number, to: number) => ({ data: all.slice(from, to + 1), error: null }) };
    mocks.select.mockReturnValue(q);
  }

  it("lets an admin read every request, paged past PostgREST's 1,000-row cap", async () => {
    mockRows();
    mocks.email = "admin@example.com";
    const rows = await listCampaignRequests({ data: {} });
    expect(rows).toHaveLength(2300);
    expect(mocks.requireAdmin).toHaveBeenCalled();
  });

  it("lets the Results pilot read without admin, checked on the signed session email", async () => {
    mockRows();
    mocks.requireAdmin.mockClear();
    mocks.email = "Gaurav.Khandelwal@ekstepplus.org";
    await expect(listCampaignRequests({ data: {} })).resolves.toHaveLength(2300);
    expect(mocks.requireAdmin).not.toHaveBeenCalled();
    expect(mocks.requireSessionRead).toHaveBeenCalled();
  });

  it("refuses any other read role", async () => {
    mockRows();
    mocks.email = "jfc@example.com";
    mocks.requireAdmin.mockRejectedValueOnce(new Error("Unauthorized"));
    await expect(listCampaignRequests({ data: {} })).rejects.toThrow("Unauthorized");
  });
});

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
    [{ schedule: { days: [], start_time: "09:00", end_time: "18:00" } }, "at least one day"],
    [{ schedule: { days: [1], start_time: "18:00", end_time: "09:00" } }, "End time"],
    [{ schedule: { days: [1], start_time: "09:00", end_time: "09:00" } }, "End time"],
    [{ max_retries: 11 }, "retries"],
    [{ retry_after_hrs: 169 }, "Retry after"],
    [{ contacts: Array.from({ length: 20001 }, () => ({})) }, "at most"],
  ])("rejects %o before writing", async (patch, msg) => {
    await expect(submitCampaignRequest({ data: { request: { ...base, ...patch } } } as never)).rejects.toThrow(msg);
  });
});
