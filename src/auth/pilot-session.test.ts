import { describe, expect, it, vi } from "vitest";
import { canRestoreStoredSession, isPilotSessionError, pilotSessionLost } from "./pilot-session";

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
    await expect(pilotSessionLost(async () => ({ alive: true }))).resolves.toBe(false);
  });

  it("logs out only when the server confirms no session", async () => {
    await expect(pilotSessionLost(async () => null)).resolves.toBe(true);
  });

  it("keeps the user signed in when the check itself fails", async () => {
    await expect(pilotSessionLost(async () => { throw new Error("offline"); })).resolves.toBe(false);
  });
});

describe("canRestoreStoredSession", () => {
  const admin = { email: "a@x.org", role: "admin" };
  it("restores an admin on refresh when the signed cookie is valid for the same email", async () => {
    await expect(canRestoreStoredSession(admin, async () => ({ alive: true, email: "a@x.org" }))).resolves.toBe(true);
  });
  it("does not restore when the signed cookie is gone or expired", async () => {
    await expect(canRestoreStoredSession(admin, async () => ({ alive: false }))).resolves.toBe(false);
  });
  it("does not restore when the cookie belongs to someone else", async () => {
    await expect(canRestoreStoredSession(admin, async () => ({ alive: true, email: "b@x.org" }))).resolves.toBe(false);
  });
  it("does not restore when the check fails", async () => {
    await expect(canRestoreStoredSession(admin, async () => { throw new Error("offline"); })).resolves.toBe(false);
  });
  it("restores low-risk roles without a server check, as before", async () => {
    const check = vi.fn();
    await expect(canRestoreStoredSession({ email: "c@x.org", role: "coordinator" }, check)).resolves.toBe(true);
    expect(check).not.toHaveBeenCalled();
  });
  it("rejects malformed stored values", async () => {
    await expect(canRestoreStoredSession({ role: "admin" }, async () => ({ alive: true, email: "a@x.org" }))).resolves.toBe(false);
  });
});
