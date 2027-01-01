import { describe, expect, it, vi } from "vitest";
import { canRestoreStoredSession, isPilotSessionError, pilotSessionLost, postLoginPath } from "./pilot-session";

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
  it("keeps the stored session when the check itself fails (server re-checks every call)", async () => {
    await expect(canRestoreStoredSession(admin, async () => { throw new Error("offline"); })).resolves.toBe(true);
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

describe("postLoginPath", () => {
  const user = { role: "user" as const, email: "u@x.org", district: null };
  const admin = { role: "admin" as const, email: "a@x.org" };
  it("returns to an allowed deep link", () => expect(postLoginPath(user, "/campaigns")).toBe("/campaigns"));
  it("falls back to the landing page for a route the role cannot open", () => expect(postLoginPath(user, "/settings")).toBe("/"));
  it.each(["//evil.com", "/\\evil.com", "https://evil.com", "/login", undefined, 42])("ignores unsafe redirect %s", (r) =>
    expect(postLoginPath(admin, r)).toBe("/user-level-analysis"));
  it("keeps the query string of an allowed deep link", () =>
    expect(postLoginPath(user, "/campaigns?date=2026-12-01&region=KA")).toBe("/campaigns?date=2026-12-01&region=KA"));
  it("checks access on the path, not the query", () => {
    expect(postLoginPath(user, "/settings?x=1")).toBe("/");
    expect(postLoginPath(admin, "/login?next=/settings")).toBe("/user-level-analysis");
  });
  it("treats the bare site address as no deep link", () => {
    expect(postLoginPath(admin, "/")).toBe("/user-level-analysis");
    expect(postLoginPath({ role: "jfc" as const, email: "j@x.org", district: "Ghaziabad" }, "/")).toBe("/user-level-analysis");
  });
  it("keeps pilot-only routes from non-pilot logins", () => expect(postLoginPath(admin, "/results")).toBe("/user-level-analysis"));
  it("keeps the Results pilot login on pilot routes", () => {
    const pilot = { role: "admin" as const, email: "gaurav.khandelwal@ekstepplus.org" };
    expect(postLoginPath(pilot, "/settings")).toBe("/results");
    expect(postLoginPath(pilot, "/results")).toBe("/results");
    expect(postLoginPath(pilot, "/user-level-analysis?d=Ghaziabad")).toBe("/user-level-analysis?d=Ghaziabad");
    expect(postLoginPath(pilot, "/campaigns")).toBe("/results");
  });
});
