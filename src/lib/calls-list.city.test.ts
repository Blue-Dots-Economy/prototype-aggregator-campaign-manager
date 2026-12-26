import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ calls: [] as Array<[string, unknown[]]>, second: false }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("./write-auth.server", () => ({ requireSessionRead: vi.fn(async () => "pilot@example.com") }));
vi.mock("@/auth/permissions", () => ({ isResultsPilot: () => true }));
vi.mock("./blue-dots-auth.server", () => ({ campaignReadScope: vi.fn(async (input: unknown) => input) }));
vi.mock("@/lib/db.server", () => {
  const query: Record<string, unknown> = {};
  for (const m of ["from", "select", "eq", "gte", "lt", "or", "order", "not"]) {
    query[m] = (...args: unknown[]) => { mocks.calls.push([m, args]); return query; };
  }
  query.range = async () => ({ data: [], error: null });
  return { sbForRead: () => query, usesSecondProject: () => mocks.second };
});

import { fetchCallsList } from "./calls-list.functions";

const run = (city: "Ghaziabad" | "Hubli-Dharwad") =>
  (fetchCallsList as unknown as (a: { data: unknown }) => Promise<unknown>)({ data: { program: "kkb", city, from: "2026-12-01", to: "2026-12-02", status: "all", offset: 0 } });
const cityCalls = () => mocks.calls.filter(([m, a]) => m === "or" || (m === "eq" && a[0] === "city_campaign"));

beforeEach(() => { mocks.calls = []; mocks.second = false; });

describe("fetchCallsList city filter", () => {
  it("uses the Review Ghaziabad rule on the legacy project", async () => {
    await run("Ghaziabad");
    expect(cityCalls()).toEqual([["or", ["city_campaign.eq.Ghaziabad,city_campaign.eq.Samadhan,language.ilike.hindi"]]]);
  });
  it("keeps city-less rows on the Ghaziabad-only cutover project", async () => {
    mocks.second = true;
    await run("Ghaziabad");
    expect(cityCalls()).toEqual([]);
  });
  it("filters Hubli-Dharwad by city", async () => {
    await run("Hubli-Dharwad");
    expect(cityCalls()).toEqual([["eq", ["city_campaign", "Hubli-Dharwad"]]]);
  });
});
