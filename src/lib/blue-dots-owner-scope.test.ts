import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArmCounts } from "./rollup.model";

const mocks = vi.hoisted(() => ({ actor: vi.fn(), verify: vi.fn(), rpc: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: vi.fn(() => "signed"), setCookie: vi.fn() }));
vi.mock("jose", () => ({ SignJWT: vi.fn(), jwtVerify: mocks.verify }));
vi.mock("./db.server", () => ({
  upProjectEnv: () => ({ url: "https://source.example.invalid", key: "test-only" }),
  sbForAuth: () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.actor }) }) }) }) }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc: mocks.rpc }) }));

import { blueDotsScope } from "./blue-dots-auth.server";
import { loadArmMembers, loadDistrictRollup } from "./rollup.server";

function arm(orgId: string, coordinatorId: string): ArmCounts {
  return {
    org_id: orgId, org_name: orgId, coordinator_org_id: coordinatorId, coordinator_org_name: null, coordinator_type: "seeker",
    s_total: 0, s_new: 0, s_active: 0, s_at_risk: 0, s_inactive: 0, s_applied: 0,
    s_strong: 0, s_moderate: 0, s_weak: 0, s_live: 0, s_draft: 0,
    s_comp_sum: 0, s_comp_users: 0, s_below60: 0,
    p_total: 0, p_new: 0, p_active: 0, p_inactive: 0, p_live_postings: 0,
    updated_at: "2026-12-13T00:00:00Z",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("BD_SESSION_SECRET", "owner-scope-test-secret");
  vi.stubEnv("NEW_SUPABASE_URL", "https://source.example.invalid");
  vi.stubEnv("NEW_SUPABASE_SERVICE_ROLE_KEY", "test-only");
  mocks.verify.mockResolvedValue({ payload: { email: "owner@example.com" } });
  mocks.actor.mockResolvedValue({ data: { role: "owner", district: "Ghaziabad", node_name: "org-a", active: true }, error: null });
  mocks.rpc.mockImplementation((name: string) => name === "get_bluedot_rollup"
    ? members([arm("org-a", "arm-1"), arm("org-a", "arm-2"), arm("org-b", "arm-3")])
    : members([]));
});

/** The member and rollup RPCs are paged with .order().range(); slice `rows` the way PostgREST would. */
function members(rows: ReadonlyArray<object>) {
  const q = { order: () => q, range: async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null }) };
  return q;
}

describe("owner coordinator scope", () => {
  it("keeps the verified owner scope without querying the obsolete table", async () => {
    await expect(blueDotsScope({ instance: "UP", aggregatorId: "org-b", coordinatorId: "arm-1" })).resolves.toMatchObject({ aggregatorId: "org-a", coordinatorId: "arm-1" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("finds a coordinator only inside the resolved owner organisation", async () => {
    const allowed = await loadDistrictRollup("UP", "org-a", 0, "arm-1");
    expect(allowed.available && allowed.orgs[0]?.coordinators[0]?.id).toBe("arm-1");
    const foreign = await loadDistrictRollup("UP", "org-a", 0, "arm-3");
    expect(foreign).toMatchObject({ available: true, orgs: [] });
  });

  it("supports an owner registered by arm ID and verifies membership before member reads", async () => {
    await loadArmMembers({ instance: "UP", aggregatorId: "arm-1", coordinatorId: "arm-2", kind: "all" });
    expect(mocks.rpc).toHaveBeenCalledWith("get_bluedot_members", { p_instance: "UP", p_org_id: "org-a", p_coordinator_id: "arm-2", p_kind: "all" });
  });

  it("pages the member RPC past PostgREST's 1,000-row cap", async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => ({ id: `m${i}`, joined: "2026-12-01", kind: "seeker", applications: 1, live_postings: 0, lifecycle: "active" }));
    mocks.rpc.mockImplementation(() => members(rows));
    const out = await loadArmMembers({ instance: "UP", aggregatorId: "org-a", kind: "all" });
    expect(out).toHaveLength(2500);
    expect(out[2499]).toMatchObject({ id: "m2499", applications: 1, livePostings: 0 });
  });

  it("pages the rollup RPC past PostgREST's 1,000-row cap and reports the newest update", async () => {
    const arms = Array.from({ length: 2300 }, (_, i) => ({ ...arm("org-a", `arm-${i}`), updated_at: i === 1700 ? "2026-12-20T00:00:00Z" : "2026-12-13T00:00:00Z" }));
    const ranges: number[][] = [];
    mocks.rpc.mockImplementation(() => {
      const q = { order: () => q, range: async (from: number, to: number) => { ranges.push([from, to]); return { data: arms.slice(from, to + 1), error: null }; } };
      return q;
    });
    const out = await loadDistrictRollup("UP", "org-a");
    expect(ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    expect(out.available && out.orgs[0]?.coordinators).toHaveLength(2300);
    expect(out).toMatchObject({ updatedAt: "2026-12-20T00:00:00Z" });
  });

  it("rejects an unknown or foreign arm before the member RPC", async () => {
    await expect(loadArmMembers({ instance: "UP", aggregatorId: "org-a", coordinatorId: "arm-3", kind: "all" })).rejects.toThrow("Unauthorized coordinator scope");
    await expect(loadArmMembers({ instance: "UP", aggregatorId: "org-a", coordinatorId: "missing", kind: "all" })).rejects.toThrow("Unauthorized coordinator scope");
    expect(mocks.rpc).not.toHaveBeenCalledWith("get_bluedot_members", expect.anything());
  });

  it("lets a user row read only its own district", async () => {
    mocks.actor.mockResolvedValue({ data: { role: "user", district: "Ghaziabad", node_name: null, active: true }, error: null });
    await expect(blueDotsScope({ instance: "UP" })).resolves.toMatchObject({ instance: "UP" });
    await expect(blueDotsScope({ instance: "KA" })).rejects.toThrow("Unauthorized district");
    mocks.actor.mockResolvedValue({ data: { role: "user", district: null, node_name: null, active: true }, error: null });
    await expect(blueDotsScope({ instance: "UP" })).rejects.toThrow("Unauthorized district");
  });

  it("propagates rollup failures instead of reporting no rollup", async () => {
    const q = { order: () => q, range: async () => ({ data: null, error: { message: "rollup unavailable" } }) };
    mocks.rpc.mockReturnValue(q);
    await expect(loadDistrictRollup("UP")).rejects.toThrow("rollup unavailable");
  });
});
