import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ deleteCookie: vi.fn(), verify: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ handler: (fn: unknown) => fn }) }));
vi.mock("@tanstack/react-start/server", () => ({ deleteCookie: mocks.deleteCookie }));

vi.mock("./write-auth.server", () => ({ verifySessionEmail: mocks.verify }));

import { fetchSessionAlive, endSession } from "./session.functions";

describe("endSession", () => {
  it("clears both server-side login cookies at the root path", async () => {
    await expect(endSession()).resolves.toEqual({ ok: true });
    expect(mocks.deleteCookie).toHaveBeenCalledWith("bd_session", { path: "/" });
    expect(mocks.deleteCookie).toHaveBeenCalledWith("cm_tokens", { path: "/" });
  });
});

describe("session check failures", () => {
  it("reports expired or missing credentials as signed out", async () => {
    mocks.verify.mockRejectedValueOnce(new Error("Please sign in again"));
    await expect(fetchSessionAlive()).resolves.toEqual({ alive: false });
  });
  it("propagates network failures so the browser keeps the session", async () => {
    mocks.verify.mockRejectedValueOnce(new Error("Unable to verify session right now."));
    await expect(fetchSessionAlive()).rejects.toThrow("Unable to verify session right now.");
  });
  it("returns the verified identity for the browser's mismatch check", async () => {
    mocks.verify.mockResolvedValueOnce("test@example.invalid");
    await expect(fetchSessionAlive()).resolves.toEqual({ alive: true, email: "test@example.invalid" });
  });
});
