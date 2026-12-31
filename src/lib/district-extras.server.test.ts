// The live reads behind People & Jobs, on a mock source: every row is read once, and one call gives both periods.
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ tables: {} as Record<string, [string, Record<string, unknown>[]]>, coords: [] as string[], cap: 1000, requests: 0 }));
vi.mock("./blue-dots-auth.server", () => ({ blueDotsClient: () => ({
  from(table: string) {
    let name = table, after = "", until = "\uffff";
    const q = {
      select: () => q, eq: () => q, not: () => q, order: () => q,
      contains: (_: string, d: string[]) => { name = d[0]; return q; },
      gt: (_: string, v: string) => { after = v; return q; }, lte: (_: string, v: string) => { until = v; return q; },
      limit: async (n: number) => { state.requests++; const [key, rows] = state.tables[name]; return { data: rows.filter(r => String(r[key]) > after && String(r[key]) <= until).sort((a, b) => String(a[key]) < String(b[key]) ? -1 : 1).slice(0, Math.min(n, state.cap)), error: null }; },
    };
    return q;
  },
  rpc(name: string) {
    const data = name === "get_bluedot_rollup" ? state.coords.map(c => ({ coordinator_org_id: c, org_id: "o1" })) : [];
    const p = { order: () => p, range: () => p, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok) };
    return p;
  },
}) }));
import { readAll, readAllParts } from "./read-all.server";
import { loadDistrictExtras, loadNumberRecords } from "./district-extras.server";
import { NO_QR, sumArms } from "./district-extras.model";

let seed = 11;
const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
const pick = <T,>(a: T[]) => a[rnd(a.length)];
const uuid = (i: number) => `${"0123456789abcdef"[i % 16]}${String(i).padStart(7, "0")}-0000-4000-8000-000000000000`;
const day = () => new Date(Date.UTC(2026, 10, 1 + rnd(50))).toISOString();
const coords = ["c1", "c2"], vias = ["link", "bulk", "jobstack_migration", "voice", "self", null];
const person = (from: number) => (_: unknown, i: number) => ({ id: uuid(from + i), created_at: day(), onboarded_by_org_id: pick([null, ...coords]), onboarded_via: pick(vias), onboarded_source_id: pick([null, "q1", "gone"]) });
const seekers = Array.from({ length: 500 }, person(0)), providers = Array.from({ length: 90 }, person(1000));
const posts = Array.from({ length: 200 }, (_, i) => ({ item_id: uuid(i), created_by: pick(providers).id, created_at: day(), lifecycle_status: pick(["live", "closed"]), positions: rnd(30), is_default_geo: false }));
Object.assign(state, { coords, cap: 20, tables: {
  seeker: ["id", seekers], provider: ["id", providers],
  bluedot_seeker_profiles: ["item_id", Array.from({ length: 450 }, (_, i) => ({ item_id: uuid(i), created_by: pick(seekers).id, created_at: day(), lifecycle_status: pick(["live", "draft"]), role_wanted_raw: pick(["Tailor", "NA", null]), is_default_geo: false, education_category: "10th" }))],
  bluedot_item_actions: ["action_id", Array.from({ length: 60 }, (_, i) => ({ action_id: uuid(i), source_item_owner: pick(seekers).id, created_at: day() }))],
  bluedot_job_postings: ["item_id", posts], bluedot_items: ["item_id", posts.map((p, i) => ({ item_id: p.item_id, role: ["Tailor", "NA", null][i % 3], employer: "Shop", lat: null, lng: null }))],
  bluedot_registration_links: ["link_id", [{ link_id: "q1", coordinator_org_id: "c1" }]], bluedot_aggregators: ["coordinator_org_id", coords.map(c => ({ coordinator_org_id: c }))],
} });

describe("reading a table", () => {
  const source = (ids: string[], cap: number) => async (after: string | null, size: number, until: string | null = null) => ({ data: ids.filter(id => (!after || id > after) && (!until || id <= until)).sort().slice(0, Math.min(size, cap)).map(id => ({ id })), error: null });
  // Bounds themselves, text ids and a server that returns fewer rows than asked for.
  const ids = [...Array.from({ length: 333 }, (_, i) => uuid(i)), "20000000-0000-0000-0000-000000000000", "e0000000-0000-0000-0000-000000000000", "item:7", "zz", "A1"];
  it.each([1000, 50, 7, 1])("in parts returns each row exactly once (server cap %i)", async (cap) => {
    expect((await readAllParts<{ id: string }>("id", source(ids, cap))).map(r => r.id).sort()).toEqual([...ids].sort());
    expect((await readAll<{ id: string }>("id", source(ids, cap), 1000, 1000)).map(r => r.id)).toEqual([...ids].sort());
  });
  it("fails instead of returning part of a table", async () => {
    let n = 0;
    await expect(readAllParts<{ id: string }>("id", async () => ++n === 5 ? { data: null, error: { message: "timeout" } } : { data: [], error: null })).rejects.toThrow("timeout");
  });
});

describe("loadDistrictExtras", () => {
  const now = { from: "2026-12-01T00:00:00.000Z", to: null }, before = { from: "2026-11-10T00:00:00.000Z", to: "2026-12-01T00:00:00.000Z" };
  it("counts every sign-up and gives the period before from the same read", async () => {
    const all = await loadDistrictExtras("UP", {});
    expect(sumArms(Object.values(all.arms)).seekers.signedUp).toBe(seekers.length);
    expect(sumArms(Object.values(all.arms)).employers.joined).toBe(providers.length);
    expect(all.prev).toBeNull();
    const reads = state.requests;
    const [both, earlier] = [await loadDistrictExtras("UP", now, null, false, before), await loadDistrictExtras("UP", before)];
    expect(both.prev).toEqual(earlier.arms);
    expect(both.readAt).toBe(all.readAt);
    expect(state.requests).toBe(reads);
  });
  it("Top jobs plus what it leaves out is the Vacancies card", async () => {
    const d = await loadDistrictExtras("UP", now), total = sumArms(Object.values(d.arms));
    expect(d.topGap.noRole).toBeGreaterThan(0);
    expect(d.topJobs.reduce((t, r) => t + r.vacancies, 0) + d.topGap.noRole + d.topGap.smaller).toBe(total.posts.periodOpenings);
  });
  it("one coordinator's vacancies split by QR code and how the MSME joined, biggest post first", async () => {
    const d = await loadDistrictExtras("UP", now), r = await loadNumberRecords("UP", "vacancies", now, null, ["c2"], false);
    expect([r.by, r.total]).toEqual(["qr", d.arms.c2.posts.periodOpenings]);
    expect(Object.fromEntries(r.split.filter(s => s.n).map(s => [s.key, s.n]))).toEqual(Object.fromEntries(Object.entries(d.qrArms.c2).filter(([, c]) => c.posts.periodOpenings).map(([k, c]) => [k, c.posts.periodOpenings])));
    expect(r.split.some(s => s.key.startsWith(`${NO_QR}:`))).toBe(true);
    const sizes = r.rows.map(x => Number(x.cells.Vacancies));
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect((await loadNumberRecords("UP", "vacancies", now, null, null, false)).by).toBe("coord");
  });
});
