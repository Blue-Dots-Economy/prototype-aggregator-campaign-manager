import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ verify: vi.fn(), client: vi.fn() }));
vi.mock("@tanstack/react-start", () => {
  const builder = {
    middleware: () => builder,
    inputValidator: () => builder,
    handler: (fn: unknown) => fn,
  };
  return {
    createServerFn: () => builder,
    createMiddleware: () => ({ client: () => ({}) }),
  };
});
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ headers: new Headers({ "x-rozgar-auth": encodeURIComponent(JSON.stringify({ email: "admin@example.com", role: "admin" })) }) }),
}));
vi.mock("./write-auth.server", () => ({ verifySessionEmail: mocks.verify }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.client }));
vi.mock("@/auth/permissions", () => ({ isAtlasPilot: () => false }));

import { atlasSetControl } from "./atlas.functions";

describe("ATLAS actor verification", () => {
  it("does not trust a forged browser admin header", async () => {
    mocks.verify.mockRejectedValue(new Error("missing signed session"));
    await expect(atlasSetControl({ data: { killed: false } })).rejects.toThrow("Not authorized for ATLAS");
    expect(mocks.client).not.toHaveBeenCalled();
  });
});
