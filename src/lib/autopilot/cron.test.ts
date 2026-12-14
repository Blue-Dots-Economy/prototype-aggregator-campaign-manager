import { afterEach, describe, expect, it, vi } from "vitest";
import { autopilotSecretRejection } from "./cron.server";

afterEach(() => vi.unstubAllEnvs());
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
