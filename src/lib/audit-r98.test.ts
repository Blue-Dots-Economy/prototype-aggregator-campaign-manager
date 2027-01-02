import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ raya: vi.fn(), before: vi.fn(), actor: vi.fn(), verify: vi.fn(), resolve: vi.fn(), save: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => { const b = { inputValidator: () => b, handler: (fn: unknown) => fn }; return b; },
}));
vi.mock("./raya-api", async (orig) => ({ ...(await orig<object>()), rayaFetch: m.raya, delay: async () => undefined }));
vi.mock("./write-auth.server", () => ({
  requireAdmin: async () => "admin@example.invalid",
  verifySessionIdentity: async () => ({ email: "x@example.invalid", source: "bd_session" }),
  isLegacyEmail: () => false,
}));
vi.mock("./concurrency-usage.server", () => ({ readConcurrencyUsage: async () => ({ batches: [], partial: false }) }));
vi.mock("./master-cohort.server", () => ({ masterClient: () => ({ rpc: m.resolve }) }));
vi.mock("./launched-batches.server", () => ({ saveLaunchedBatch: m.save }));
const db = vi.hoisted(() => {
  const q: Record<string, unknown> = {};
  Object.assign(q, { select: () => q, eq: () => q, maybeSingle: m.actor, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok) });
  return { from: () => q };
});
vi.mock("./db.server", () => ({ sbFor: () => db, sbForAuth: () => db, upProjectEnv: () => ({}) }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));
// The phones of recent batches come from Supabase: answer that client here.
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "gte", "order", "in"]) q[k] = () => q;
      q.range = async (from: number) => m.before(table, from);
      return q;
    },
  }),
}));

import { rayaCreateBatch, rayaStartBatch } from "./raya.functions";
import { createMasterBatch } from "./master-cohort.functions";
import { campaignReadScope } from "./blue-dots-auth.server";
import { RayaApiError } from "./raya-api";
import { startOutcome } from "./launch-safety";
import { recordsFor, topJobs } from "./bluedots-records.model";

const call = (fn: unknown, data: unknown) => (fn as (a: { data: unknown }) => Promise<any>)({ data });
const person = (phone: string) => ({ contact_name: "A", contact_phone: phone, country_code: "91", _region: "GZB" });
const recent = (table: string, from: number) => from > 0 ? { data: [], error: null } : table === "launched_batches"
  ? { data: [{ batch_id: "old", created_at: "2027-01-02T00:00:00Z" }], error: null }
  : { data: [{ normalized_phone: "9876543210", batch_id: "old" }], error: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SUPABASE_URL", "https://x.example.invalid"); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  m.raya.mockResolvedValue({ batchId: "b1" });
  m.before.mockImplementation(recent);
  m.actor.mockResolvedValue({ data: null, error: null });
  m.resolve.mockResolvedValue({ data: { contacts: [person("9876543210"), person("+91 91234 56789")] }, error: null });
});

describe("repeat calls are checked when the batch is created", () => {
  const pick = { filters: { program: "kkb", region: "GZB" }, agentId: "a", batchName: "b" };
  it("leaves them out of a Pick from master batch", async () => {
    expect(await call(createMasterBatch, { ...pick, leaveOutRepeats: true })).toMatchObject({ count: 1, leftOut: 1 });
    expect(m.raya.mock.calls[0][1].json.contacts.map((c: { contact_phone: string }) => c.contact_phone)).toEqual(["+91 91234 56789"]);
    expect(m.save.mock.calls[0][0].inputRows).toHaveLength(1);
  });
  it("leaves them out of an upload and says who", async () => {
    expect(await call(rayaCreateBatch, { agentId: "a", batchName: "b", contacts: [person("9876543210"), person("9123456789")], leaveOutRepeats: true })).toMatchObject({ ok: true, leftOut: ["9876543210"] });
    expect(m.raya.mock.calls[0][1].json.contacts).toHaveLength(1);
  });
  it("keeps them when the admin chose to", async () => {
    expect(await call(createMasterBatch, { ...pick, leaveOutRepeats: false })).toMatchObject({ count: 2, leftOut: 0 });
  });
  it("creates nothing when nobody is left or the check fails", async () => {
    await expect(call(rayaCreateBatch, { agentId: "a", batchName: "b", contacts: [person("9876543210")], leaveOutRepeats: true })).rejects.toThrow("Everyone in this audience");
    m.before.mockResolvedValue({ data: null, error: { message: "down" } });
    await expect(call(createMasterBatch, { ...pick, leaveOutRepeats: true })).rejects.toThrow("Could not check who was called");
    expect(m.raya).not.toHaveBeenCalled();
  });
});

describe("a start without a clear answer", () => {
  const start = { batchId: "b1", concurrency: 1 };
  it("returns a refusal, and throws when calls may have started", async () => {
    m.raya.mockRejectedValue(new RayaApiError(400, {}, "bad schedule"));
    expect(await call(rayaStartBatch, start)).toEqual({ refused: "bad schedule" });
    m.raya.mockRejectedValue(new RayaApiError(502, {}, "bad gateway"));
    await expect(call(rayaStartBatch, start)).rejects.toThrow("bad gateway");
    m.raya.mockRejectedValue(new TypeError("fetch failed"));
    await expect(call(rayaStartBatch, start)).rejects.toThrow("fetch failed");
    expect(await call(rayaStartBatch, { ...start, concurrency: 99 })).toMatchObject({ refused: expect.stringContaining("Lines must be") });
  });
  it("reads Raya's status without guessing", () => {
    expect(["running", "draft", "pending", "", null].map(startOutcome)).toEqual(["started", "not_started", "unknown", "unknown", "unknown"]);
  });
});

describe("campaign and call reads", () => {
  it("refuse Samadhan and keep HHH on Ghaziabad", async () => {
    m.actor.mockResolvedValue({ data: { role: "samadhan", district: "Ghaziabad", active: true }, error: null });
    await expect(campaignReadScope({ state: "all" })).rejects.toThrow("Unauthorized");
    m.actor.mockResolvedValue({ data: { role: "hhh", district: "UP", active: true }, error: null });
    expect(await campaignReadScope({ state: "all" })).toMatchObject({ state: "GZB" });
  });
});

describe("People & Jobs never shows a phone number typed into a name or role", () => {
  const providers = [{ id: "m", onboarded_by_org_id: "c", onboarded_source_id: null, created_at: "2026-12-10T05:00:00Z", onboarded_via: null }];
  const postings = [{ item_id: "j", created_by: "m", created_at: "2026-12-10T05:00:00Z", lifecycle_status: "live", positions: 2, employer: "Sharma Traders 9876543210", role: "Helper call 98765 43210" }];
  const records = (metric: "msmes" | "posts") => recordsFor(metric, { users: [], profiles: [], applies: [], providers, postings } as never, { from: null, to: null } as never, () => "c");
  it("in the record lists", () => {
    expect(records("msmes")[0].cells).toMatchObject({ MSME: "Sharma Traders" });
    expect(records("posts")[0].cells).toMatchObject({ MSME: "Sharma Traders", "Job role": "Helper call" });
  });
  it("in Top jobs", () => {
    const names = topJobs(postings, [{ created_by: "s", role_wanted_raw: "Driver 9123456789" }]).flatMap((r) => r.names);
    expect(names.length).toBeGreaterThan(0);
    expect(names.join(" ")).not.toMatch(/\d{5}/);
  });
});
