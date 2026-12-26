import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT, generateKeyPair, createLocalJWKSet, exportJWK } from "jose";

const mocks = vi.hoisted(() => ({ cookies: {} as Record<string, string | undefined>, actor: vi.fn(), keys: undefined as unknown }));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: (name: string) => mocks.cookies[name], setCookie: vi.fn() }));
vi.mock("jose", async (orig) => ({ ...(await orig<typeof import("jose")>()), createRemoteJWKSet: () => mocks.keys }));
vi.mock("./db.server", () => {
  const chain = { select: () => chain, eq: () => chain, maybeSingle: () => mocks.actor() };
  return {
    upProjectEnv: () => ({ url: "https://source.example.invalid", key: "test-only" }),
    sbForAuth: () => ({ from: () => chain }),
  };
});

import { blueDotsScope, NO_MY_BLUEDOTS } from "./blue-dots-auth.server";

const ISSUER = "https://auth-bluedots.bluedotseconomy.org/auth/realms/bluedots";
let privateKey: CryptoKey;
beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  mocks.keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), alg: "RS256" }] });
});
async function coordinator(claims: Record<string, unknown>, key: CryptoKey = privateKey, issuer = ISSUER) {
  const access_token = await new SignJWT(claims).setProtectedHeader({ alg: "RS256" }).setIssuer(issuer).setExpirationTime("1h").sign(key);
  mocks.cookies = { cm_tokens: JSON.stringify({ access_token, org_id: "org_forged", aggregator_id: "agg_forged" }) };
}
beforeEach(() => {
  mocks.cookies = {};
  mocks.actor.mockReset().mockResolvedValue({ data: null, error: null });
});

describe("blueDotsScope for Keycloak coordinators", () => {
  it("reads only the coordinator's own arm in its verified district", async () => {
    await coordinator({ email: "c@example.invalid", signalstack_org_id: "org_abc", district: "Hubli" });
    expect(await blueDotsScope({ instance: "KA", aggregatorId: "org_parent", coordinatorId: "org_other" })).toEqual({ instance: "KA", coordinatorId: "org_abc", aggregatorId: null });
  });
  it("refuses another district", async () => {
    await coordinator({ email: "c@example.invalid", signalstack_org_id: "org_abc", district: "Ghaziabad" });
    await expect(blueDotsScope({ instance: "KA" })).rejects.toThrow("Unauthorized district");
  });
  it("says My Bluedots is not available when the token lacks an org or district", async () => {
    await coordinator({ email: "c@example.invalid", signalstack_org_id: "org_abc" });
    await expect(blueDotsScope({ instance: "UP" })).rejects.toThrow(NO_MY_BLUEDOTS);
    await coordinator({ email: "c@example.invalid", district: "Ghaziabad" });
    await expect(blueDotsScope({ instance: "UP" })).rejects.toThrow(NO_MY_BLUEDOTS);
  });
  it("rejects tokens not signed by the issuer, or from another issuer", async () => {
    const other = (await generateKeyPair("RS256")).privateKey;
    await coordinator({ signalstack_org_id: "org_abc", district: "Ghaziabad" }, other);
    await expect(blueDotsScope({ instance: "UP" })).rejects.toThrow("Please sign in again");
    await coordinator({ signalstack_org_id: "org_abc", district: "Ghaziabad" }, privateKey, "https://evil.example.invalid");
    await expect(blueDotsScope({ instance: "UP" })).rejects.toThrow("Please sign in again");
  });
  it("blocks a deactivated registry account", async () => {
    mocks.actor.mockResolvedValue({ data: { active: false }, error: null });
    await coordinator({ email: "c@example.invalid", signalstack_org_id: "org_abc", district: "Ghaziabad" });
    await expect(blueDotsScope({ instance: "UP" })).rejects.toThrow("Unauthorized");
  });
  it("still needs some credential", async () => {
    await expect(blueDotsScope({ instance: "UP" })).rejects.toThrow("Please sign in again");
  });
});
