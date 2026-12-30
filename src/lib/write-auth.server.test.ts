import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookie: vi.fn(),
  verify: vi.fn(),
  actor: vi.fn(),
  reviewer: vi.fn(),
}));

vi.mock("@tanstack/react-start/server", () => ({ getCookie: mocks.cookie }));
vi.mock("jose", () => ({ jwtVerify: mocks.verify, createRemoteJWKSet: vi.fn(() => ({})) }));
vi.mock("./db.server", () => ({
  sbForAuth: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => table === "app_users" ? mocks.actor() : mocks.reviewer(),
        }),
      }),
    }),
  }),
}));

import { verifySessionEmail, requireLaunch, requireAdmin, requireSessionRead, requireWriteAccess } from "./write-auth.server";

function credential(email = "person@example.com", coordinator = false) {
  mocks.cookie.mockImplementation((name: string) => {
    if (name === "bd_session") return coordinator ? undefined : "signed-session";
    if (name === "cm_tokens") return coordinator ? JSON.stringify({ access_token: "coordinator-token" }) : undefined;
    return undefined;
  });
  mocks.verify.mockImplementation(async (token: string) => {
    if (token !== "signed-session" && token !== "coordinator-token") throw new Error("bad token");
    return { payload: coordinator ? { preferred_username: email } : { email } };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("BD_SESSION_SECRET", "auth-helper-test-secret");
  credential();
  mocks.actor.mockResolvedValue({ data: { role: "admin", active: true }, error: null });
  mocks.reviewer.mockResolvedValue({ data: null, error: null });
});

describe("requireAdmin", () => {
  it("accepts only an active registry admin and returns the verified email", async () => {
    await expect(requireAdmin()).resolves.toBe("person@example.com");
  });

  it.each([
    ["non-admin", { role: "user", active: true }],
    ["inactive admin", { role: "admin", active: false }],
    ["missing registry row", null],
  ])("rejects a %s", async (_name, actor) => {
    mocks.actor.mockResolvedValue({ data: actor, error: null });
    await expect(requireAdmin()).rejects.toThrow("Unauthorized");
  });

  it("rejects a registry lookup failure and a forged credential", async () => {
    mocks.actor.mockResolvedValue({ data: null, error: { message: "failed" } });
    await expect(requireAdmin()).rejects.toThrow("Unauthorized");
    mocks.cookie.mockReturnValue(undefined);
    await expect(requireAdmin()).rejects.toThrow("Unauthorized");
  });
});

describe("requireSessionRead", () => {
  it.each(["jfc_readonly", "voicera", "coordinator", "jfc", "admin"])("allows an active %s registry account", async (role) => {
    mocks.actor.mockResolvedValue({ data: { role, active: true }, error: null });
    await expect(requireSessionRead()).resolves.toBe("person@example.com");
  });

  it("accepts a reviewer without an app_users row", async () => {
    mocks.actor.mockResolvedValue({ data: null, error: null });
    mocks.reviewer.mockResolvedValue({ data: { email: "person@example.com" }, error: null });
    await expect(requireSessionRead()).resolves.toBe("person@example.com");
  });

  it("accepts a legacy account without an app_users row", async () => {
    credential("admin@bluedots.com");
    mocks.actor.mockResolvedValue({ data: null, error: null });
    await expect(requireSessionRead()).resolves.toBe("admin@bluedots.com");
  });

  it("accepts coordinator SSO through cm_tokens", async () => {
    credential("coordinator@example.com", true);
    mocks.actor.mockResolvedValue({ data: { role: "coordinator", active: true }, error: null });
    await expect(requireSessionRead()).resolves.toBe("coordinator@example.com");
    expect(mocks.verify).toHaveBeenCalledWith("coordinator-token", expect.anything(), expect.objectContaining({ algorithms: ["RS256"] }));
  });

  it("rejects inactive, unknown and errored registry identities", async () => {
    mocks.actor.mockResolvedValue({ data: { role: "user", active: false }, error: null });
    await expect(requireSessionRead()).rejects.toThrow("Unauthorized");
    mocks.actor.mockResolvedValue({ data: null, error: null });
    await expect(requireSessionRead()).rejects.toThrow("Unauthorized");
    mocks.actor.mockResolvedValue({ data: null, error: { message: "failed" } });
    await expect(requireSessionRead()).rejects.toThrow("Unable to verify read access");
  });

  it("rejects missing and invalid credentials", async () => {
    mocks.cookie.mockReturnValue(undefined);
    await expect(requireSessionRead()).rejects.toThrow("Please sign in again");
    mocks.cookie.mockReturnValue("invalid");
    await expect(requireSessionRead()).rejects.toThrow("Please sign in again");
  });
});

describe("requireWriteAccess", () => {
  it.each(["jfc_readonly", "voicera"])("keeps %s read-only", async (role) => {
    mocks.actor.mockResolvedValue({ data: { role, active: true }, error: null });
    await expect(requireWriteAccess()).rejects.toThrow("read-only");
  });

  it("returns the verified writer identity", async () => {
    mocks.actor.mockResolvedValue({ data: { role: "user", active: true }, error: null });
    await expect(requireWriteAccess()).resolves.toBe("person@example.com");
  });
});

describe("coordinator SSO reads without a registry row", () => {
  it("allows a verified cm_tokens coordinator", async () => {
    credential("coord@example.com", true);
    mocks.actor.mockResolvedValue({ data: null, error: null });
    await expect(requireSessionRead()).resolves.toBe("coord@example.com");
  });

  it("still rejects the same email from bd_session, an invalid token, and anonymous callers", async () => {
    mocks.actor.mockResolvedValue({ data: null, error: null });
    credential("coord@example.com");
    await expect(requireSessionRead()).rejects.toThrow("Unauthorized");
    credential("coord@example.com", true);
    mocks.verify.mockRejectedValue(new Error("bad token"));
    await expect(requireSessionRead()).rejects.toThrow("Please sign in again");
    mocks.cookie.mockReturnValue(undefined);
    await expect(requireSessionRead()).rejects.toThrow("Please sign in again");
  });
});

describe("requireLaunch", () => {
  it.each(["admin", "jfc"])("allows active registry %s", async (role) => {
    mocks.actor.mockResolvedValue({ data: { role, active: true }, error: null });
    await expect(requireLaunch()).resolves.toBe("person@example.com");
  });
  it.each(["coordinator", "owner", "ecosystem", "user", "jfc_readonly", "voicera"])("denies %s", async (role) => {
    mocks.actor.mockResolvedValue({ data: { role, active: true }, error: null });
    await expect(requireLaunch()).rejects.toThrow("Unauthorized");
  });
  it("rejects reviewer/legacy-only identities, inactive actors and invalid credentials", async () => {
    credential("admin@bluedots.com");
    mocks.actor.mockResolvedValue({ data: null, error: null });
    mocks.reviewer.mockResolvedValue({ data: { email: "admin@bluedots.com" }, error: null });
    await expect(requireLaunch()).rejects.toThrow("Unauthorized");
    mocks.actor.mockResolvedValue({ data: { role: "jfc", active: false }, error: null });
    await expect(requireLaunch()).rejects.toThrow("Unauthorized");
    mocks.actor.mockResolvedValue({ data: null, error: { message: "offline" } });
    await expect(requireLaunch()).rejects.toThrow("Unauthorized");
    mocks.cookie.mockReturnValue(undefined);
    await expect(requireLaunch()).rejects.toThrow("Unauthorized");
  });
});

describe("session verification network failures", () => {
  it.each([new TypeError("fetch failed"), Object.assign(new Error("keys unavailable"), { code: "ERR_JWKS_TIMEOUT" }), new Error("refresh 503: service unavailable")])("does not call a transient failure session expiry", async (error) => {
    mocks.verify.mockRejectedValueOnce(error);
    await expect(verifySessionEmail()).rejects.toThrow("Unable to verify session right now.");
  });
  it("still rejects invalid credentials", async () => {
    mocks.verify.mockRejectedValueOnce(new Error("bad token"));
    await expect(verifySessionEmail()).rejects.toThrow("Please sign in again");
  });
});
