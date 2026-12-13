import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ eq: vi.fn(), update: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("./write-auth.server", () => ({ requireWriteAccess: vi.fn(async () => "admin@example.com") }));
vi.mock("@/lib/db.server", () => ({
  sbForAuth: () => ({ from: () => ({ update: mocks.update }) }),
}));

import { setCampaignRequestStatus } from "./campaign-requests.functions";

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
