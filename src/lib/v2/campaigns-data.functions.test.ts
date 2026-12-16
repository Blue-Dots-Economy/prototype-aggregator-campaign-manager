import { beforeEach, describe, expect, it, vi } from "vitest";

// Records each query's filters and serves pages from two fixed row sets (ISO dates vs everything else).
const state = vi.hoisted(() => ({ iso: [] as Record<string, unknown>[], other: [] as Record<string, unknown>[], calls: [] as string[] }));
function builder() {
  const f: { kind?: "iso" | "other"; gt?: string; lo?: string; hi?: string; limit?: number } = {};
  const b = {
    select: () => b,
    eq: () => b,
    like: () => { f.kind = "iso"; return b; },
    gte: (c: string, v: string) => { if (c === "id") f.lo = v; return b; },
    lt: (c: string, v: string) => { if (c === "id") f.hi = v; return b; },
    or: () => { f.kind = "other"; return b; },
    gt: (_c: string, v: string) => { f.gt = v; return b; },
    order: () => b,
    limit: (n: number) => { f.limit = n; return b; },
    then: (resolve: (v: unknown) => unknown) => {
      const src = f.kind === "iso" ? state.iso : state.other;
      state.calls.push(`${f.kind}:${f.gt ?? ""}`);
      const page = src.filter((r) => (!f.gt || String(r.id) > f.gt) && (!f.lo || String(r.id) >= f.lo) && (!f.hi || String(r.id) < f.hi)).slice(0, f.limit);
      return Promise.resolve({ data: page, error: null }).then(resolve);
    },
  };
  return b;
}
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = { inputValidator: (v: (d: unknown) => unknown) => ({ handler: (h: (a: { data: unknown }) => unknown) => (a: { data: unknown }) => h({ data: v(a.data) }) }) };
    return chain;
  },
}));
vi.mock("../write-auth.server", () => ({ requirePilot: async () => "pilot@example.invalid" }));
vi.mock("../db.server", () => ({ sbForRead: () => ({ from: () => builder() }) }));

import { fetchCampaignTable } from "./campaigns-data.functions";

const row = (id: string, o: Record<string, unknown>) => ({
  id, campaign_type: "KKB_Hindi_Day3", campaign_date: "2026-12-10", language: "Hindi", city_campaign: "Ghaziabad",
  call_outcome: "completed", call_answered: false, applied_to_job: false, tried_to_apply: false, job_status: "", raw_js: "",
  drop_reason: "", call_dt: "", jobs_applied: null, ...o,
});

beforeEach(() => { state.iso = []; state.other = []; state.calls = []; vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", ""); });

describe("fetchCampaignTable", () => {
  it("pages by id past 1,000 rows and adds rows dated only by their call time", async () => {
    state.iso = Array.from({ length: 1500 }, (_, i) => row(String(i).padStart(5, "0"), {}));
    state.other = [
      row("a1", { campaign_date: "", call_dt: "2026-12-10 09:00" }),
      row("a2", { campaign_date: "10/12/2026", call_dt: "" }),
      row("a3", { campaign_date: "", call_dt: "2026-12-10 10:00", campaign_type: "" }),
    ];
    const run = fetchCampaignTable as unknown as (a: { data: unknown }) => Promise<{ campaigns: { uploaded: number }[]; noType: number; noDate: number; truncated: boolean }>;
    const r = await run({ data: { program: "kkb", from: "2026-12-10", to: "2026-12-10" } });
    expect(r.campaigns).toHaveLength(1);
    expect(r.campaigns[0].uploaded).toBe(1501);
    expect(r.noType).toBe(1);
    expect(r.noDate).toBe(1);
    expect(r.truncated).toBe(false);
    expect(state.calls).toContain("iso:00999");
  });
});
