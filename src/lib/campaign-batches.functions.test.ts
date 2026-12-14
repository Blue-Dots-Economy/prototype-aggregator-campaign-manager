import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";

const mocks = vi.hoisted(() => ({ cookie: vi.fn(), actor: vi.fn(), reviewer: vi.fn(), rpc: vi.fn(), query: vi.fn(), single: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: mocks.cookie }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => { let validate = (x: unknown) => x; const builder = { inputValidator: (fn: typeof validate) => { validate = fn; return builder; }, handler: (fn: (input: { data: unknown }) => unknown) => async (input: { data: unknown }) => fn({ data: validate(input.data) }) }; return builder; } }));
vi.mock("./db.server", () => ({ sbForAuth: () => ({ from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: table === "app_users" ? mocks.actor : mocks.reviewer }) }) }) }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({
  rpc: mocks.rpc,
  from: (table: string) => {
    const query: { table: string; columns?: string; filters: Array<[string, unknown]> } = { table, filters: [] };
    const chain = {
      select(columns: string) { query.columns = columns; return chain; },
      eq(key: string, value: unknown) { query.filters.push([key, value]); return chain; },
      in(key: string, value: unknown) { query.filters.push([key, value]); return chain; },
      order() { return chain; },
      limit() { return Promise.resolve(mocks.query(query)); },
      maybeSingle() { return Promise.resolve(mocks.single(query)); },
    };
    return chain;
  },
}) }));

import { getBatchCallStats, getBatchDeep, getCampaignDeep } from "./campaign-batches.functions";

const secret = "campaign-batch-test-signing-secret";
const header = { batch_id: "batch-1", name: "Batch one", agent_id: "ka", agent_name: "KKB Kannada", status: "completed", total_contacts: 3, created_at: "2026-12-10", synced_at: "2026-12-11", schedule: null };
async function signed(role = "admin") {
  mocks.actor.mockResolvedValue({ data: { role, active: true }, error: null });
  const token = await new SignJWT({ email: "gaurav.khandelwal@ekstepplus.org" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(secret));
  mocks.cookie.mockImplementation((name: string) => name === "bd_session" ? token : undefined);
}

beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubEnv("BD_SESSION_SECRET", secret);
  vi.stubEnv("SUPABASE_URL", "https://campaigns.example.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "campaign_batch_deep" ? { kpis: { calls: 0 }, people: [] } : [], error: null }));
  mocks.query.mockImplementation((query: { table: string }) => {
    if (query.table === "program_agents") return { data: [
      { agent_id: "ka", name: "KKB Kannada", program: "kkb" },
      { agent_id: "hi", name: "KKB Hindi", program: "kkb" },
    ], error: null };
    if (query.table === "raya_batches") return { data: [{ batch_id: "batch-1", agent_id: "ka" }], error: null };
    if (query.table === "launched_batches") return { data: [{ batch_id: "batch-1", agent_id: "ka", city_campaign: "Hubli-Dharwad" }], error: null };
    return { data: [], error: null };
  });
  mocks.single.mockImplementation((query: { table: string }) => ({ data: query.table === "raya_batches" ? header : { batch_id: "batch-1", agent_id: "ka", city_campaign: "Hubli-Dharwad" }, error: null }));
  await signed();
});

describe("campaign batch signed reads", () => {
  it("rejects a read without a signed session", async () => {
    mocks.cookie.mockReturnValue(undefined);
    await expect(getBatchCallStats({ data: { program: "kkb", batchIds: ["batch-1"] } })).rejects.toThrow("sign in");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects 101 ids and unsafe id syntax", async () => {
    await expect(getBatchCallStats({ data: { program: "kkb", batchIds: Array.from({ length: 101 }, (_, i) => `b-${i}`) } })).rejects.toThrow();
    await expect(getBatchCallStats({ data: { program: "kkb", batchIds: ["a;drop"] } })).rejects.toThrow("Invalid batch id");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("forces VoiceEra program, date, registered city and launched-batch scope", async () => {
    await signed("voicera");
    await getBatchCallStats({ data: { program: "dkb", batchIds: ["batch-1"] } });
    expect(mocks.rpc).toHaveBeenCalledWith("campaign_batch_stats", { p_batch_ids: ["batch-1"], p_program: "kkb", p_from: "2026-12-02" });
    expect(mocks.query).toHaveBeenCalledWith(expect.objectContaining({ table: "launched_batches", filters: expect.arrayContaining([["city_campaign", "Hubli-Dharwad"]]) }));
  });

  it("returns null for a VoiceEra batch without a matching launched row", async () => {
    await signed("voicera");
    mocks.single.mockImplementation((query: { table: string }) => ({ data: query.table === "raya_batches" ? header : null, error: null }));
    mocks.query.mockImplementation((query: { table: string }) => {
      if (query.table === "program_agents") return { data: [{ agent_id: "ka", name: "KKB Kannada", program: "kkb" }], error: null };
      if (query.table === "launched_batches") return { data: [], error: null };
      return { data: [{ batch_id: "batch-1", agent_id: "ka" }], error: null };
    });
    await expect(getBatchDeep({ data: { program: "kkb", batchId: "batch-1" } })).resolves.toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("filters VoiceEra peers to matching launched batches", async () => {
    await signed("voicera");
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "campaign_batch_peers" ? [{ batch_id: "batch-1" }, { batch_id: "outside" }] : { kpis: { calls: 0 }, people: [] }, error: null }));
    mocks.query.mockImplementation((query: { table: string }) => {
      if (query.table === "program_agents") return { data: [{ agent_id: "ka", name: "KKB Kannada", program: "kkb" }], error: null };
      if (query.table === "launched_batches") return { data: [{ batch_id: "batch-1", agent_id: "ka", city_campaign: "Hubli-Dharwad" }], error: null };
      return { data: [], error: null };
    });
    const result = await getBatchDeep({ data: { program: "kkb", batchId: "batch-1" } });
    expect(result?.peers).toEqual([{ batch_id: "batch-1" }]);
  });

  it("returns the campaign empty state when no scoped batch is recorded", async () => {
    mocks.query.mockImplementation((query: { table: string }) => ({ data: query.table === "program_agents" ? [{ agent_id: "ka", name: "KKB Kannada", program: "kkb" }] : [], error: null }));
    await expect(getCampaignDeep({ data: { program: "kkb", campaignType: "job_outreach", date: "2026-12-10" } })).resolves.toEqual({ batchIds: [] });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("refuses a VoiceEra campaign before its date cutoff", async () => {
    await signed("voicera");
    await expect(getCampaignDeep({ data: { program: "kkb", campaignType: "job_outreach", date: "2026-12-01" } })).resolves.toEqual({ batchIds: [] });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
