import { describe, expect, it, vi } from "vitest";
import { isPilotSessionError, resolvePilotHydration, type PilotServerSession } from "./pilot-session";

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

  it("clears a pilot when the server has no valid session", async () => {
    await expect(resolvePilotHydration({ email: verified.email, role: "jfc" }, async () => null)).resolves.toBeNull();
  });

  it("clears a non-pilot JFC as before without calling the server", async () => {
    const fetchServer = vi.fn(async () => verified);
    await expect(resolvePilotHydration({ email: "jfc@example.com", role: "jfc" }, fetchServer)).resolves.toBeNull();
    expect(fetchServer).not.toHaveBeenCalled();
  });

  it("never silently restores an admin, including a pilot admin", async () => {
    await expect(resolvePilotHydration({ email: verified.email, role: "admin" }, async () => ({ ...verified, role: "admin" }))).resolves.toBeNull();
  });
});

describe("pilot session expiry detection", () => {
  it.each([
    new Error("Please sign in again to view Blue Dots"),
    new Error("Unauthorized"),
    new Error("JWTExpired"),
    new Error("Session middleware: missing session"),
  ])("recognizes $message", (error) => expect(isPilotSessionError(error)).toBe(true));

  it("ignores unrelated query failures", () => expect(isPilotSessionError(new Error("Network unavailable"))).toBe(false));
});
