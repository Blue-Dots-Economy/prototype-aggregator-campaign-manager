import { describe, expect, it, vi } from "vitest";

const failing = new Set<string>();
vi.mock("./blue-dots-auth.server", () => ({
  blueDotsClient: (inst: string) => {
    const result = failing.has(inst)
      ? { count: null, data: null, error: { message: "" }, status: 503 }
      : { count: 7, data: [{ created_at: "2026-12-15T05:00:00Z" }], error: null, status: 200 };
    const chain: Record<string, unknown> = {};
    for (const m of ["from", "select", "eq", "gte", "not", "order", "limit"]) chain[m] = () => chain;
    chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej);
    return chain;
  },
}));

import { countLiveJobs } from "./ecosystem.bluedot.server";

describe("countLiveJobs", () => {
  it("keeps the states that could be counted", async () => {
    failing.clear(); failing.add("KA");
    vi.stubEnv("KA_SUPABASE_URL", "https://ka.example.invalid");
    vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", "k");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await countLiveJobs(["UP", "KA"])).toEqual([
      { state: "UP", total: 7, open: 7, today: 7, lastPostedAt: "2026-12-15T05:00:00Z" },
    ]);
    vi.unstubAllEnvs();
  });
  it("leaves KA out when its own source is not configured", async () => {
    failing.clear();
    vi.stubEnv("KA_SUPABASE_URL", "");
    expect((await countLiveJobs(["UP", "KA"])).map((s) => s.state)).toEqual(["UP"]);
    vi.unstubAllEnvs();
  });
  it("throws when no state could be counted", async () => {
    failing.clear(); failing.add("UP"); failing.add("KA");
    await expect(countLiveJobs(["UP", "KA"])).rejects.toThrow("No state could be counted");
  });
});
