import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";

const mocks = vi.hoisted(() => ({ cookie: vi.fn(), actor: vi.fn(), from: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ handler: (fn: unknown) => fn }),
}));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: mocks.cookie }));
vi.mock("./db.server", () => ({
  sbForAuth: () => ({
    from: mocks.from.mockImplementation(() => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.actor }) }) }),
    })),
  }),
}));

import { fetchPilotSession } from "./pilot-session.functions";

const secret = "pilot-session-test-only-signing-secret";
const email = "gaurav.khandelwal@ekstepplus.org";
async function token(forEmail = email) {
  return new SignJWT({ email: forEmail }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(secret));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("BD_SESSION_SECRET", secret);
  mocks.actor.mockResolvedValue({
    data: { role: "jfc", name: "Gaurav", district: "Ghaziabad", program: "kkb", node_type: "district", node_name: "Ghaziabad" },
    error: null,
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("fetchPilotSession", () => {
  it("returns the active registry row for the signed pilot identity", async () => {
    mocks.cookie.mockReturnValue(await token());
    await expect(fetchPilotSession()).resolves.toEqual({
      email,
      role: "jfc",
      name: "Gaurav",
      district: "Ghaziabad",
      program: "kkb",
      node_type: "district",
      node_name: "Ghaziabad",
    });
    expect(mocks.from).toHaveBeenCalledWith("app_users");
  });

  it("rejects a signed non-pilot identity without reading the registry", async () => {
    mocks.cookie.mockReturnValue(await token("jfc@example.com"));
    await expect(fetchPilotSession()).resolves.toBeNull();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("returns null when the active registry account is absent", async () => {
    mocks.cookie.mockReturnValue(await token());
    mocks.actor.mockResolvedValue({ data: null, error: null });
    await expect(fetchPilotSession()).resolves.toBeNull();
  });

  it("returns null for a missing or invalid signed cookie", async () => {
    mocks.cookie.mockReturnValueOnce(undefined).mockReturnValueOnce("invalid");
    await expect(fetchPilotSession()).resolves.toBeNull();
    await expect(fetchPilotSession()).resolves.toBeNull();
  });
});
