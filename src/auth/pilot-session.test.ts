import { describe, expect, it } from "vitest";
import { isPilotSessionError, pilotSessionLost } from "./pilot-session";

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
