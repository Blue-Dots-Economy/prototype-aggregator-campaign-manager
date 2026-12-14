import { describe, expect, it, vi } from "vitest";
import { isPilotSessionError, pilotSessionLost, resolvePilotHydration, type PilotServerSession } from "./pilot-session";

const verified: PilotServerSession = {
  email: "gaurav.khandelwal@ekstepplus.org",
  role: "jfc",
  name: "Server name",
  district: "Ghaziabad",
  program: "kkb",
  node_type: "district",
  node_name: "Ghaziabad",
};

describe("pilot session hydration", () => {
  it("restores a pilot from a valid server session, not stored role data", async () => {
    const stored = { email: verified.email, role: "coordinator", name: "Stale browser name" };
    await expect(resolvePilotHydration(stored, async () => verified)).resolves.toEqual({
      email: verified.email,
      role: "jfc",
      name: "Server name",
      district: "Ghaziabad",
      program: "kkb",
      nodeType: "district",
      nodeName: "Ghaziabad",
    });
  });

  it("keeps the stored pilot session as a hint when the server cannot be reached", async () => {
    const stored = { email: verified.email, role: "jfc", name: "Stored name" };
    await expect(resolvePilotHydration(stored, async () => { throw new TypeError("Failed to fetch"); })).resolves.toMatchObject({
      email: verified.email,
      role: "jfc",
      name: "Stored name",
    });
  });

  it("clears a pilot when the server has no valid session", async () => {
    await expect(resolvePilotHydration({ email: verified.email, role: "jfc" }, async () => null)).resolves.toBeNull();
  });

  it("clears a non-pilot JFC as before without calling the server", async () => {
    const fetchServer = vi.fn(async () => verified);
    await expect(resolvePilotHydration({ email: "jfc@example.com", role: "jfc" }, fetchServer)).resolves.toBeNull();
    expect(fetchServer).not.toHaveBeenCalled();
  });

  it("restores a pilot admin only from a verified server session", async () => {
    await expect(resolvePilotHydration({ email: verified.email, role: "admin" }, async () => ({ ...verified, role: "admin" }))).resolves.toMatchObject({ email: verified.email, role: "admin" });
    await expect(resolvePilotHydration({ email: verified.email, role: "admin" }, async () => null)).resolves.toBeNull();
  });

  it("never restores a non-pilot admin", async () => {
    const fetchServer = vi.fn(async () => ({ ...verified, email: "admin@example.com", role: "admin" as const }));
    await expect(resolvePilotHydration({ email: "admin@example.com", role: "admin" }, fetchServer)).resolves.toBeNull();
    expect(fetchServer).not.toHaveBeenCalled();
  });
});

describe("pilot session expiry detection", () => {
  it.each([
    new Error("Please sign in again to view Blue Dots"),
    new Error("Unauthorized"),
    new Error("JWTExpired"),
    new Error('"exp" claim timestamp check failed'),
    new Error("Session middleware: missing session"),
  ])("treats $message as a hint to check", (error) => expect(isPilotSessionError(error)).toBe(true));

  it("ignores unrelated query failures", () => expect(isPilotSessionError(new Error("Network unavailable"))).toBe(false));

  it("keeps the user signed in when the server still has a valid session (scope error, not expiry)", async () => {
    await expect(pilotSessionLost(async () => verified)).resolves.toBe(false);
  });

  it("logs out only when the server confirms no session", async () => {
    await expect(pilotSessionLost(async () => null)).resolves.toBe(true);
  });

  it("keeps the user signed in when the check itself fails", async () => {
    await expect(pilotSessionLost(async () => { throw new Error("offline"); })).resolves.toBe(false);
  });
});
