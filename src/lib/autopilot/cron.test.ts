import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const mocks = vi.hoisted(() => ({ tonight: vi.fn(), build: vi.fn() }));
vi.mock("./read.server", () => ({ loadTonight: mocks.tonight }));
vi.mock("./plan.server", () => ({ buildAutopilotPlans: mocks.build }));
import { autopilotSecretRejection, runAutopilotCron } from "./cron.server";

afterEach(() => vi.unstubAllEnvs());
beforeEach(() => {
  vi.clearAllMocks();
  mocks.build.mockResolvedValue({ status: "ok", plans: [{ city: "gzb", skipped: false, people: 2, lines: 1 }], warnings: [] });
});
const none = async () => null;

describe("Autopilot cron shared secret", async () => {
  it("returns 503 while AUTOPILOT_SECRET is unset", async () => {
    vi.stubEnv("AUTOPILOT_SECRET", "");
    const response = (await autopilotSecretRejection(new Request("https://example.invalid/api/public/cron/autopilot?job=build"), none));
    expect(response?.status).toBe(503);
  });
  it("returns 401 without a bearer secret and with a wrong secret", async () => {
    vi.stubEnv("AUTOPILOT_SECRET", "autopilot-test-secret");
    expect((await autopilotSecretRejection(new Request("https://example.invalid"), none))?.status).toBe(401);
    expect((await autopilotSecretRejection(new Request("https://example.invalid", { headers: { authorization: "Bearer wrong" } }), none))?.status).toBe(401);
  });
  it("accepts only the exact bearer credential", async () => {
    vi.stubEnv("AUTOPILOT_SECRET", "autopilot-test-secret");
    expect((await autopilotSecretRejection(new Request("https://example.invalid", { headers: { authorization: "Bearer autopilot-test-secret" } }), none))).toBeNull();
  });
});

describe("Ghaziabad-only Autopilot schedules", () => {
  it("does not wait for an old unfinished Hubli plan before skipping a complete GZB build", async () => {
    mocks.tonight.mockResolvedValue({ plans: [
      { city: "gzb", completedAt: "2026-12-15T10:00:00Z", status: "draft", lines: 1 },
      { city: "hubli", completedAt: null, status: "draft", lines: 0 },
    ] });
    await expect(runAutopilotCron("build", false, {} as SupabaseClient)).resolves.toMatchObject({ job: "build", skipped: true });
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it("refills from the GZB empty state without inspecting Hubli", async () => {
    mocks.tonight.mockResolvedValue({ plans: [
      { city: "gzb", completedAt: "2026-12-15T10:00:00Z", status: "draft", lines: 0 },
      { city: "hubli", completedAt: null, status: "approved", lines: 10 },
    ] });
    await expect(runAutopilotCron("refill", false, {} as SupabaseClient)).resolves.toMatchObject({ job: "refill", skipped: false, plans: 1 });
    expect(mocks.build).toHaveBeenCalledOnce();
  });
});
