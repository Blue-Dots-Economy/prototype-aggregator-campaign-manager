import { describe, expect, it, vi } from "vitest";

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => {
      const result = table === "seeker_profiles"
        ? { count: null, error: { message: "profile count failed" } }
        : { data: [], error: null };
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: () => chain,
        gt: () => chain,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
      };
      return chain;
    },
  }),
}));
import { loadEcosystemFromBlueDots } from "./ecosystem.bluedot.server";

describe("Blue Dots ecosystem counts", () => {
  it("propagates profile-count errors instead of turning them into zero", async () => {
    vi.stubEnv("ECO_SUPABASE_URL", "https://eco.example");
    vi.stubEnv("ECO_SUPABASE_SERVICE_ROLE_KEY", "test-key");
    await expect(loadEcosystemFromBlueDots("UP", "Ghaziabad")).rejects.toThrow("profile count failed");
  });
});
