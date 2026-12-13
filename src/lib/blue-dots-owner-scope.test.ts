import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ actor: vi.fn(), coordinator: vi.fn(), verify: vi.fn(), from: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: vi.fn(() => "signed"), setCookie: vi.fn() }));
vi.mock("jose", () => ({ SignJWT: vi.fn(), jwtVerify: mocks.verify }));
vi.mock("./db.server", () => ({
  sbForAuth: () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.actor }) }) }) }) }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: mocks.from.mockImplementation(() => ({
      select: () => ({ eq: () => ({ maybeSingle: mocks.coordinator }) }),
    })),
  }),
}));

import { blueDotsScope } from "./blue-dots-auth.server";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEW_SUPABASE_URL", "https://source.example.invalid");
  vi.stubEnv("NEW_SUPABASE_SERVICE_ROLE_KEY", "test-only");
  mocks.verify.mockResolvedValue({ payload: { email: "owner@example.com" } });
  mocks.actor.mockResolvedValue({ data: { role: "owner", district: "Ghaziabad", node_name: "org-a", active: true }, error: null });
  mocks.coordinator.mockResolvedValue({ data: { org_id: "org-a" }, error: null });
});

describe("owner coordinator scope", () => {
  it("allows a coordinator arm belonging to the owner's organisation", async () => {
    await expect(blueDotsScope({ instance: "UP", aggregatorId: "org-b", coordinatorId: "arm-1" })).resolves.toMatchObject({ aggregatorId: "org-a", coordinatorId: "arm-1" });
    expect(mocks.from).toHaveBeenCalledWith("bluedot_aggregators");
  });

  it("rejects a coordinator arm from another organisation", async () => {
    mocks.coordinator.mockResolvedValue({ data: { org_id: "org-b" }, error: null });
    await expect(blueDotsScope({ instance: "UP", aggregatorId: "org-b", coordinatorId: "arm-1" })).rejects.toThrow("Unauthorized coordinator scope");
  });

  it("rejects an unknown arm instead of falling back to district-wide access", async () => {
    mocks.coordinator.mockResolvedValue({ data: null, error: null });
    await expect(blueDotsScope({ instance: "UP", coordinatorId: "missing" })).rejects.toThrow("Unauthorized coordinator scope");
  });
});
