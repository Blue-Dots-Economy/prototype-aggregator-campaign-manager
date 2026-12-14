import { afterEach, describe, expect, it, vi } from "vitest";
import { autopilotSecretRejection } from "./cron.server";

afterEach(() => vi.unstubAllEnvs());

describe("Autopilot cron shared secret", () => {
  it("returns 503 while AUTOPILOT_SECRET is unset", async () => {
    vi.stubEnv("AUTOPILOT_SECRET", "");
    const response = autopilotSecretRejection(new Request("https://example.invalid/api/public/cron/autopilot?job=build"));
    expect(response?.status).toBe(503);
  });
  it("returns 401 without a bearer secret and with a wrong secret", () => {
    vi.stubEnv("AUTOPILOT_SECRET", "autopilot-test-secret");
    expect(autopilotSecretRejection(new Request("https://example.invalid"))?.status).toBe(401);
    expect(autopilotSecretRejection(new Request("https://example.invalid", { headers: { authorization: "Bearer wrong" } }))?.status).toBe(401);
  });
  it("accepts only the exact bearer credential", () => {
    vi.stubEnv("AUTOPILOT_SECRET", "autopilot-test-secret");
    expect(autopilotSecretRejection(new Request("https://example.invalid", { headers: { authorization: "Bearer autopilot-test-secret" } }))).toBeNull();
  });
});
