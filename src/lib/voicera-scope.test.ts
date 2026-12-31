import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";

const mocks = vi.hoisted(() => ({ cookie: vi.fn(), actor: vi.fn(), reviewer: vi.fn(), rpc: vi.fn(), query: vi.fn(), sheet: vi.fn(), master: vi.fn(), second: vi.fn(() => false), kaRpc: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: mocks.cookie, setCookie: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: (fn: unknown) => fn,
  createServerFn: () => {
    const builder = { inputValidator: (_fn: unknown) => builder, handler: (fn: unknown, implementation?: unknown) => implementation ?? fn };
    return builder;
  },
}));
vi.mock("./db.server", () => ({
  upProjectEnv: () => ({ url: "https://new.test", key: "test-only" }),
  sbForAuth: () => ({ from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: table === "app_users" ? mocks.actor : mocks.reviewer }) }) }) }),
  sbFor: () => ({ from: mocks.query, rpc: mocks.rpc }),
  sbForRead: (_program?: string, region?: string) => (region === "KA" && mocks.kaRpc.getMockImplementation() ? { from: mocks.query, rpc: mocks.kaRpc } : { from: mocks.query, rpc: mocks.rpc }),
  usesSecondProject: mocks.second,
}));
vi.mock("./sheets.server", () => ({ getCallDetail: mocks.sheet }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: mocks.master }) }));

import { campaignReadScope } from "./blue-dots-auth.server";
import { fetchReviewCalls, fetchReviewCallsByIds, fetchReviewCall, fetchCallDetail, fetchExistingReviews, fetchAllReviewedCallIds, fetchReviewedCallIds } from "./review.functions";
import { fetchProgramAggregates, fetchFunnelCallIds, fetchKkbDropAnalysis, fetchFunnelDurations, fetchKkbCallOutcomes, fetchCampaignList, fetchCampaignDropCauses, fetchDkbDropAnalysis, fetchDkbCampaignCauses, syncProgramSnapshot } from "./snapshot.functions";
import { saveNorthStar, fetchNorthStar } from "./north-star.functions";

const secret = "voicera-test-only-signing-secret";
const outOfScope = { dataset: "dkb" as const, program: "dkb" as const, state: "GZB", cityCampaign: "Ghaziabad", dateFrom: "2020-01-01", dateTo: "2026-01-01", campaignType: "normal", channel: "inbound" };
function query(result: unknown) {
  const chain = {
    select: vi.fn((..._args: unknown[]) => chain), eq: vi.fn((..._args: unknown[]) => chain), gte: vi.fn((..._args: unknown[]) => chain), in: vi.fn((..._args: unknown[]) => chain), or: vi.fn((..._args: unknown[]) => chain),
    order: vi.fn((..._args: unknown[]) => chain), range: vi.fn((..._args: unknown[]) => chain), limit: vi.fn((..._args: unknown[]) => chain),
    maybeSingle: vi.fn(async () => ({ data: null as Record<string, unknown> | null, error: null as { code?: string; message: string } | null })),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
  };
  return chain;
}
async function signed(role = "voicera") {
  mocks.actor.mockResolvedValue({ data: { role, active: true }, error: null });
  const token = await new SignJWT({ email: "scope-test@example.invalid", role: "admin" })
    .setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(secret));
  mocks.cookie.mockImplementation((name: string) => name === "bd_session" ? token : undefined);
}
beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubEnv("BD_SESSION_SECRET", secret);
  vi.stubEnv("KA_SUPABASE_URL", "");
  vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", "");
  mocks.rpc.mockResolvedValue({ data: {}, error: null });
  mocks.reviewer.mockResolvedValue({ data: null, error: null });
  await signed();
});

describe("VoiceEra server scope", () => {
  it("forces KKB despite requested DKB and a forged admin claim", async () => {
    expect(await campaignReadScope(outOfScope)).toMatchObject({ program: "kkb", dataset: "kkb" });
  });
  it("forces Karnataka / Hubli-Dharwad despite Ghaziabad inputs", async () => {
    expect(await campaignReadScope(outOfScope)).toMatchObject({ state: "KA", cityCampaign: "Hubli-Dharwad" });
  });
  it("forces 2 Dec 2026 onward and keeps a valid client end date", async () => {
    expect(await campaignReadScope(outOfScope)).toMatchObject({ dateFrom: "2026-12-02", dateTo: "2026-01-01" });
    expect(await campaignReadScope({ ...outOfScope, dateTo: undefined })).toMatchObject({ dateFrom: "2026-12-02", dateTo: null });
  });
  it("forces all campaign types and keeps only a real channel", async () => {
    expect(await campaignReadScope(outOfScope)).toMatchObject({ campaignType: "all", channel: "inbound" });
    expect(await campaignReadScope({ ...outOfScope, channel: "sms" })).toMatchObject({ channel: "all" });
  });
  it("lets VoiceEra narrow dates, campaign and channel but never widen program, region or start date", async () => {
    const narrowed = await campaignReadScope({ ...outOfScope, dateFrom: "2026-12-10", dateTo: "2026-12-15", campaign: "hubli-1", channel: "outbound" });
    expect(narrowed).toMatchObject({ program: "kkb", dataset: "kkb", state: "KA", cityCampaign: "Hubli-Dharwad", dateFrom: "2026-12-10", dateTo: "2026-12-15", campaign: "hubli-1", channel: "outbound" });
    for (const dateFrom of ["2026-12-01", "2026-12-1", "not-a-date", "2026-13-45", null, 20261210]) {
      expect(await campaignReadScope({ ...outOfScope, dateFrom })).toMatchObject({ dateFrom: "2026-12-02" });
    }
    expect(await campaignReadScope({ ...outOfScope, dateTo: "garbage" })).toMatchObject({ dateTo: null });
    expect(await campaignReadScope({ ...outOfScope, campaign: undefined })).toMatchObject({ campaign: null });
    expect(await campaignReadScope({ ...outOfScope, state: "all", program: "all", cityCampaign: "all" })).toMatchObject({ state: "KA", program: "kkb", cityCampaign: "Hubli-Dharwad" });
  });
  it("blocks a lapsed session instead of allowing an unscoped read", async () => {
    mocks.cookie.mockReturnValue(undefined);
    await expect(campaignReadScope(outOfScope)).rejects.toThrow("Please sign in again");
  });
  it("blocks an invalid signed credential instead of allowing an unscoped read", async () => {
    mocks.cookie.mockReturnValue("forged");
    await expect(campaignReadScope(outOfScope)).rejects.toThrow("Please sign in again");
  });
  it("blocks an inactive registry account", async () => {
    mocks.actor.mockResolvedValue({ data: { role: "voicera", active: false }, error: null });
    await expect(campaignReadScope(outOfScope)).rejects.toThrow("Unauthorized");
  });
  it("blocks registry lookup errors and unknown identities", async () => {
    mocks.actor.mockResolvedValue({ data: null, error: { message: "failed" } });
    await expect(campaignReadScope(outOfScope)).rejects.toThrow("Unable to verify read access");
    mocks.actor.mockResolvedValue({ data: null, error: null });
    await expect(campaignReadScope(outOfScope)).rejects.toThrow("Unauthorized");
  });
  it("accepts reviewers without an app_users row", async () => {
    mocks.actor.mockResolvedValue({ data: null, error: null });
    mocks.reviewer.mockResolvedValue({ data: { email: "scope-test@example.invalid" }, error: null });
    expect(await campaignReadScope(outOfScope)).toEqual(outOfScope);
  });
  it("accepts legacy accounts without an app_users row", async () => {
    mocks.actor.mockResolvedValue({ data: null, error: null });
    const token = await new SignJWT({ email: "admin@bluedots.com" })
      .setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(secret));
    mocks.cookie.mockImplementation((name: string) => name === "bd_session" ? token : undefined);
    expect(await campaignReadScope(outOfScope)).toEqual(outOfScope);
  });
  it("leaves a normal JFC's requested scope unchanged", async () => {
    await signed("jfc");
    expect(await campaignReadScope(outOfScope)).toEqual(outOfScope);
  });
  for (const targeted of [false, true]) {
    it(`adds server query boundaries to the ${targeted ? "targeted" : "paginated"} Review list`, async () => {
      const chain = query({ data: [], count: 0, error: null });
      mocks.query.mockReturnValue(chain);
      if (targeted) await fetchReviewCallsByIds({ data: { dataset: "dkb", ids: ["out-of-scope"], cityCampaign: "Ghaziabad", dateFrom: "2020-01-01" } });
      else await fetchReviewCalls({ data: { dataset: "dkb", cityCampaign: "Ghaziabad", dateFrom: "2020-01-01" } });
      expect(chain.eq).toHaveBeenCalledWith("program", "kkb");
      expect(chain.eq).toHaveBeenCalledWith("city_campaign", "Hubli-Dharwad");
      expect(chain.gte).toHaveBeenCalledWith("campaign_date", "2026-12-02");
      expect(chain.select.mock.calls[0]?.[0]).not.toMatch(/\bdata\b/);
      if (!targeted) expect(chain.or).toHaveBeenCalledWith(expect.stringContaining('call_outcome.not.in.("unanswered","Unanswered"'));
    });
  }
  it("denies a detail outside the scope before any remote fallback", async () => {
    const chain = query({ data: [], error: null });
    mocks.query.mockReturnValue(chain);
    await expect(fetchCallDetail({ data: { dataset: "kkb", callId: "old-gzb" } })).rejects.toThrow("outside your scope");
    expect(chain.eq).toHaveBeenCalledWith("city_campaign", "Hubli-Dharwad");
    expect(chain.gte).toHaveBeenCalledWith("campaign_date", "2026-12-02");
    expect(mocks.master).not.toHaveBeenCalled();
    expect(mocks.sheet).not.toHaveBeenCalled();
    expect(await fetchReviewCall({ data: { dataset: "kkb", callId: "old-gzb" } })).toBeNull();
  });
  it("overrides Overview RPC parameters and its background breakdowns", async () => {
    await fetchProgramAggregates({ data: outOfScope });
    await fetchKkbDropAnalysis({ data: outOfScope });
    await fetchFunnelDurations({ data: outOfScope });
    await fetchKkbCallOutcomes({ data: outOfScope });
    for (const call of mocks.rpc.mock.calls) {
      expect(call[1]).toMatchObject({ _state: "KA", _date_from: "2026-12-02", _date_to: "2026-01-01", _campaign_type: "all", _channel: "inbound" });
    }
    expect(mocks.rpc).toHaveBeenCalledWith("get_program_aggregate_payload", expect.objectContaining({ _program: "kkb" }));
  });
  it("does not return existing reviews for an out-of-scope call", async () => {
    const chain = query({ data: [], error: null });
    mocks.query.mockReturnValue(chain);
    expect(await fetchExistingReviews({ data: { callId: "gzb-call" } })).toEqual([]);
    expect(chain.eq).toHaveBeenCalledWith("city_campaign", "Hubli-Dharwad");
    expect(chain.gte).toHaveBeenCalledWith("campaign_date", "2026-12-02");
    expect(mocks.query).not.toHaveBeenCalledWith("transcript_reviews");
  });
  it("keeps Overview reviewed IDs scoped before they reach the client", async () => {
    // Reviews are read first, then each call_id is confirmed inside the Hubli-Dharwad scope.
    const reviews = query({ data: [{ call_id: "c1", job_id: null, reviewer_email: "r@example.invalid" }], error: null });
    const calls = query({ data: [], error: null });
    mocks.query.mockReturnValueOnce(reviews).mockReturnValueOnce(query({ data: [], error: null })).mockReturnValue(calls);
    expect(await fetchAllReviewedCallIds({ data: { program: "dkb" } })).toEqual([]);
    expect(reviews.eq).toHaveBeenCalledWith("dataset", "kkb");
    expect(calls.eq).toHaveBeenCalledWith("program", "kkb");
    expect(calls.eq).toHaveBeenCalledWith("city_campaign", "Hubli-Dharwad");
    expect(calls.gte).toHaveBeenCalledWith("campaign_date", "2026-12-02");
    expect(calls.in).toHaveBeenCalledWith("call_id", ["c1"]);
    expect(mocks.sheet).not.toHaveBeenCalled();
  });
  it("scopes Ghaziabad logins' reviews by city alone (they have no date bound)", async () => {
    await signed("hhh");
    const reviews = query({ data: [{ call_id: "c1", job_id: null, reviewer_email: "r@example.invalid" }], error: null });
    const calls = query({ data: [], error: null });
    mocks.query.mockReturnValueOnce(reviews).mockReturnValueOnce(query({ data: [], error: null })).mockReturnValue(calls);
    expect(await fetchAllReviewedCallIds({ data: { program: "kkb" } })).toEqual([]);
    expect(calls.or).toHaveBeenCalledWith("city_campaign.eq.Ghaziabad,city_campaign.eq.Samadhan,language.ilike.hindi");
    expect(calls.gte).not.toHaveBeenCalled();
    expect(mocks.sheet).not.toHaveBeenCalled();
    mocks.query.mockReset();
    const outside = query({ data: [], error: null });
    mocks.query.mockReturnValue(outside);
    expect(await fetchExistingReviews({ data: { callId: "hubli-call", dataset: "dkb" } })).toEqual([]);
    expect(outside.eq).toHaveBeenCalledWith("program", "dkb");
    expect(mocks.query).not.toHaveBeenCalledWith("transcript_reviews");
  });
  it("scopes campaign lists and causes while denying VoiceEra DKB breakdowns", async () => {
    await fetchCampaignList({ data: { program: "dkb", state: "GZB", dateFrom: "2020-01-01" } });
    await fetchCampaignDropCauses({ data: { campaign: "selected-campaign", state: "GZB", dateFrom: "2020-01-01" } });
    expect(await fetchDkbDropAnalysis({ data: { state: "GZB" } })).toEqual({ stages: [], buckets: [], maxCell: 0, grandTotal: 0 });
    expect(await fetchDkbCampaignCauses({ data: { campaign: "selected-campaign", state: "GZB" } })).toEqual({ sampleCalls: 0, region: null, phaseShare: [] });
    expect(mocks.rpc).toHaveBeenCalledWith("get_campaign_list", expect.objectContaining({ _program: "kkb", _state: "KA", _date_from: "2026-12-02" }));
    expect(mocks.rpc).toHaveBeenCalledWith("get_campaign_drop_causes", expect.objectContaining({ _campaign: "selected-campaign", _state: "KA", _date_from: "2026-12-02" }));
    expect(mocks.rpc).not.toHaveBeenCalledWith("get_dkb_drop_analysis", expect.anything());
    expect(mocks.rpc).not.toHaveBeenCalledWith("get_dkb_campaign_causes", expect.anything());
  });
  it("rejects sync and North Star writes without touching the database", async () => {
    await expect(syncProgramSnapshot({ data: { program: "kkb" } })).rejects.toThrow("read-only");
    await expect(saveNorthStar({ data: { program: "kkb", key: "pickup_to_app", threshold: 1 } })).rejects.toThrow("read-only");
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it("loads the KA master transcript on demand and retries raya_call_id", async () => {
    const chain = query({ data: [], error: null });
    chain.maybeSingle.mockResolvedValue({ data: { channel: "outbound", data: {} }, error: null });
    mocks.query.mockReturnValue(chain);
    vi.stubEnv("KA_SUPABASE_URL", "https://source.example.invalid");
    vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", "test-key");
    // A master row with a blank transcript and recording is skipped like a miss.
    const first = query({ data: [{ call_transcript: " ", call_summary: "", call_recording_url: null }], error: null });
    const second = query({ data: [{ call_transcript: "test transcript", call_summary: "test summary", call_recording_url: "test recording" }], error: null });
    mocks.master.mockReturnValueOnce(first).mockReturnValueOnce(second);
    expect(await fetchCallDetail({ data: { dataset: "kkb", callId: "ka-call" } })).toEqual({ call_transcript: "test transcript", final_summary: "test summary", call_recording_url: "test recording", effectiveTab: "ka_master" });
    expect(first.eq).toHaveBeenCalledWith("call_id", "ka-call");
    expect(second.eq).toHaveBeenCalledWith("raya_call_id", "ka-call");
    expect(mocks.sheet).not.toHaveBeenCalled();
  });
  it("rethrows real Review detail database errors", async () => {
    const chain = query({ data: [], error: null });
    chain.maybeSingle.mockResolvedValue({ data: null, error: { code: "XX000", message: "database read failed" } });
    mocks.query.mockReturnValue(chain);
    await expect(fetchReviewCall({ data: { dataset: "kkb", callId: "call-1" } })).rejects.toThrow("database read failed");
  });
  it("uses stable call_id ordering for reviewed-ID offset pages", async () => {
    const chain = query({ data: [], error: null });
    mocks.query.mockReturnValue(chain);
    await fetchReviewedCallIds({ data: { email: "ignored@example.com", program: "kkb" } });
    expect(chain.order).toHaveBeenCalledWith("call_id", { ascending: true });
    await signed("jfc");
    await fetchAllReviewedCallIds({ data: { program: "kkb" } });
    expect(chain.order).toHaveBeenCalledWith("call_id", { ascending: true });
  });
  it("propagates campaign breakdown failures instead of returning zeros", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "RPC unavailable" } });
    await expect(fetchKkbDropAnalysis({ data: outOfScope })).rejects.toThrow("RPC unavailable");
    await expect(fetchCampaignList({ data: { program: "kkb" } })).rejects.toThrow("RPC unavailable");
    await expect(fetchCampaignDropCauses({ data: { campaign: "Campaign" } })).rejects.toThrow("RPC unavailable");
    await signed("jfc");
    await expect(fetchDkbDropAnalysis({ data: { state: "GZB" } })).rejects.toThrow("RPC unavailable");
    await expect(fetchDkbCampaignCauses({ data: { campaign: "Campaign", state: "GZB" } })).rejects.toThrow("RPC unavailable");
  });
  it("propagates North Star read failures", async () => {
    mocks.query.mockReturnValue(query({ data: null, error: { message: "North Star unavailable" } }));
    await expect(fetchNorthStar({ data: { program: "kkb" } })).rejects.toThrow("North Star unavailable");
  });
  it("KKB all swaps in the KA project's Hubli campaigns and keeps the main list if that read fails", async () => {
    await signed("admin");
    vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", "test");
    {
      const item = (campaignType: string, region: string) => ({ campaignType, campaignDate: "2026-12-01", region, totalCalls: 1 });
      mocks.rpc.mockImplementation(async (_name: string, args: { _state: string }) =>
        args._state === "KA" ? { data: [item("hubli-new", "KA")], error: null } : { data: [item("gzb", "GZB"), item("hubli-stale", "KA")], error: null });
      const ok = await fetchCampaignList({ data: { program: "kkb" } });
      expect(ok.items.map((c) => c.campaignType)).toEqual(["gzb", "hubli-new"]);
      expect(ok.kaUnavailable).toBeUndefined();
      mocks.rpc.mockImplementation(async (_name: string, args: { _state: string }) =>
        args._state === "KA" ? { data: null, error: { message: "KA down" } } : { data: [item("gzb", "GZB"), item("hubli-stale", "KA")], error: null });
      const down = await fetchCampaignList({ data: { program: "kkb" } });
      expect(down.items.map((c) => c.campaignType)).toEqual(["gzb", "hubli-stale"]);
      expect(down.kaUnavailable).toBe(true);
      mocks.rpc.mockImplementation(async (_name: string, args: { _state: string }) =>
        args._state === "KA" ? { data: [item("mixed", "KA")], error: null } : { data: [{ ...item("mixed", ""), region: null, totalCalls: 5 }], error: null });
      const mixed = await fetchCampaignList({ data: { program: "kkb" } });
      expect(mixed.items.map((c) => [c.campaignType, c.totalCalls])).toEqual([["mixed", 5]]);
      // After the cutover the main project holds no Hubli calls: both rows stay, as in the totals.
      mocks.second.mockReturnValue(true);
      const both = await fetchCampaignList({ data: { program: "kkb" } });
      expect(both.items.map((c) => c.totalCalls).sort()).toEqual([1, 5]);
    }
  });
  it("KKB all adds the KA project's Hubli totals only under cutover routing, and keeps main if KA fails", async () => {
    await signed("admin");
    vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", "test");
    const payload = (calls: number, answered: number, avg: number) => ({ data: {
      stateRowCount: calls, connectionCount: 1,
      aggregates: { kpis: { total_rows: calls }, perDay: [{ day: "1", date: "2026-12-01", type: "t", language: "hi", rows: calls, answered, engaged: 0, converted: 0, new_jobs: 0, answered_pct: 0, high_intent: 0 }], regions: [] },
      metrics: { program: "kkb", totalCalls: calls, answeredCalls: answered, avgDuration: avg },
    }, error: null });
    mocks.rpc.mockResolvedValue(payload(68050, 100, 60));
    mocks.kaRpc.mockResolvedValue(payload(63079, 300, 20));
    // Legacy routing: the routed project already holds KA rows, so no merge.
    mocks.second.mockReturnValue(false);
    expect((await fetchProgramAggregates({ data: { program: "kkb" } })).totalRows).toBe(68050);
    expect(mocks.kaRpc).not.toHaveBeenCalled();
    // Cutover routing: Ghaziabad + Hubli.
    mocks.second.mockReturnValue(true);
    const merged = await fetchProgramAggregates({ data: { program: "kkb" } });
    expect(merged.totalRows).toBe(131129);
    expect(merged.metrics.totalCalls).toBe(131129);
    expect(merged.metrics.avgDuration).toBe(30);
    expect(merged.aggregates.perDay).toHaveLength(1);
    expect(mocks.kaRpc).toHaveBeenCalledWith("get_program_aggregate_payload", expect.objectContaining({ _program: "kkb", _state: "KA" }));
    // A state filter never merges.
    mocks.kaRpc.mockClear();
    await fetchProgramAggregates({ data: { program: "kkb", state: "GZB" } });
    expect(mocks.kaRpc).not.toHaveBeenCalled();
    // Call outcomes ("uploaded / not dialled") add up the same way.
    mocks.rpc.mockResolvedValue({ data: [{ outcome: "pending", n: 2 }, { outcome: "answered", n: 5 }], error: null });
    mocks.kaRpc.mockResolvedValue({ data: [{ outcome: "answered", n: 7 }], error: null });
    expect(await fetchKkbCallOutcomes({ data: {} })).toEqual({ outcomes: [{ outcome: "answered", n: 12 }, { outcome: "pending", n: 2 }] });
    mocks.rpc.mockResolvedValue(payload(68050, 100, 60));
    // KA failure: main numbers unchanged.
    mocks.kaRpc.mockResolvedValue({ data: null, error: { message: "KA down" } });
    const partial = await fetchProgramAggregates({ data: { program: "kkb" } });
    expect(partial.totalRows).toBe(68050);
    expect(partial.missingSource).toBe("Hubli-Dharwad");
    // Stage call ids and durations add Hubli too.
    mocks.rpc.mockImplementation(async (name: string) => name === "get_funnel_call_ids" ? { data: { count: 1, ids: ["g1"] }, error: null }
      : name === "get_funnel_durations" ? { data: { picked: 60 }, error: null } : { data: { answeredCalls: 1 }, error: null });
    mocks.kaRpc.mockImplementation(async (name: string) => name === "get_funnel_call_ids" ? { data: { count: 2, ids: ["k1", "k2"] }, error: null }
      : name === "get_funnel_durations" ? { data: { picked: 30 }, error: null } : { data: { answeredCalls: 2 }, error: null });
    expect(await fetchFunnelCallIds({ data: { program: "kkb", stage: "picked" } })).toEqual({ count: 3, ids: ["g1", "k1", "k2"] });
    expect(await fetchFunnelDurations({ data: { program: "kkb" } })).toEqual({ durations: { picked: 40 } });
    mocks.rpc.mockReset();
    mocks.kaRpc.mockReset();
    // Main failure: stays a failure, never Hubli-only totals.
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "main down" } });
    mocks.kaRpc.mockResolvedValue(payload(63079, 300, 20));
    const failed = await fetchProgramAggregates({ data: { program: "kkb" } });
    expect(failed.error).toBe("main down");
    expect(failed.totalRows).toBe(0);
  });
  it("KKB all keeps the UP data and flags kaUnavailable when only the Hubli read fails", async () => {
    await signed("admin");
    vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", "test");
    mocks.second.mockReturnValue(true);
    mocks.rpc.mockImplementation(async (name: string) => ({
      get_funnel_call_ids: { data: { count: 1, ids: ["g1"] }, error: null },
      get_funnel_durations: { data: { picked: 60 }, error: null },
      get_kkb_call_outcomes: { data: [{ outcome: "answered", n: 5 }], error: null },
      get_kkb_drop_analysis: { data: { stages: [{ key: "s", label: "S" }], buckets: [], maxCell: 0, grandTotal: 4 }, error: null },
      get_campaign_drop_causes: { data: { sampleCalls: 9, region: "GZB", highIntentNonApply: { segment: 0, top: [] }, phaseShare: [] }, error: null },
    } as Record<string, unknown>)[name] ?? { data: { answeredCalls: 1 }, error: null });
    mocks.kaRpc.mockResolvedValue({ data: null, error: { message: "KA down" } });
    expect(await fetchFunnelCallIds({ data: { program: "kkb", stage: "picked" } })).toEqual({ count: 1, ids: ["g1"], kaUnavailable: true });
    expect(await fetchFunnelDurations({ data: { program: "kkb" } })).toEqual({ durations: { picked: 60 }, kaUnavailable: true });
    expect(await fetchKkbCallOutcomes({ data: {} })).toEqual({ outcomes: [{ outcome: "answered", n: 5 }], kaUnavailable: true });
    expect(await fetchKkbDropAnalysis({ data: {} })).toMatchObject({ grandTotal: 4, kaUnavailable: true });
    expect(await fetchCampaignDropCauses({ data: { campaign: "c" } })).toMatchObject({ sampleCalls: 9, kaUnavailable: true });
    // A state filter never reads KA, so it is never flagged.
    expect((await fetchKkbCallOutcomes({ data: { state: "GZB" } })).kaUnavailable).toBeUndefined();
  });
});
