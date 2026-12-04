import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";

const mocks = vi.hoisted(() => ({ cookie: vi.fn(), actor: vi.fn(), rpc: vi.fn(), query: vi.fn(), sheet: vi.fn(), master: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: mocks.cookie, setCookie: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: (fn: unknown) => fn,
  createServerFn: () => {
    const builder = { inputValidator: (_fn: unknown) => builder, handler: (fn: unknown, implementation?: unknown) => implementation ?? fn };
    return builder;
  },
}));
vi.mock("./db.server", () => ({
  sbForAuth: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.actor }) }) }) }),
  sbFor: () => ({ from: mocks.query, rpc: mocks.rpc }),
  sbForRead: () => ({ from: mocks.query, rpc: mocks.rpc }),
}));
vi.mock("./sheets.server", () => ({ getCallDetail: mocks.sheet }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: mocks.master }) }));

import { campaignReadScope } from "./blue-dots-auth.server";
import { fetchReviewCalls, fetchReviewCallsByIds, fetchReviewCall, fetchCallDetail, fetchExistingReviews, fetchAllReviewedCallIds } from "./review.functions";
import { fetchProgramAggregates, fetchKkbDropAnalysis, fetchFunnelDurations, fetchKkbCallOutcomes, syncProgramSnapshot } from "./snapshot.functions";
import { saveNorthStar } from "./north-star.functions";

const secret = "voicera-test-only-signing-secret";
const outOfScope = { dataset: "dkb" as const, program: "dkb" as const, state: "GZB", cityCampaign: "Ghaziabad", dateFrom: "2020-01-01", dateTo: "2026-01-01", campaignType: "normal", channel: "inbound" };
function query(result: unknown) {
  const chain = {
    select: vi.fn((..._args: unknown[]) => chain), eq: vi.fn((..._args: unknown[]) => chain), gte: vi.fn((..._args: unknown[]) => chain), in: vi.fn((..._args: unknown[]) => chain),
    order: vi.fn((..._args: unknown[]) => chain), range: vi.fn((..._args: unknown[]) => chain), limit: vi.fn((..._args: unknown[]) => chain),
    maybeSingle: vi.fn(async () => ({ data: null as Record<string, unknown> | null, error: null })),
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
  await signed();
});

describe("VoiceEra server scope", () => {
  it("forces KKB despite requested DKB and a forged admin claim", async () => {
    expect(await campaignReadScope(outOfScope)).toMatchObject({ program: "kkb", dataset: "kkb" });
  });
  it("forces Karnataka / Hubli-Dharwad despite Ghaziabad inputs", async () => {
    expect(await campaignReadScope(outOfScope)).toMatchObject({ state: "KA", cityCampaign: "Hubli-Dharwad" });
  });
  it("forces 2 Dec 2026 onward without an upper bound", async () => {
    expect(await campaignReadScope(outOfScope)).toMatchObject({ dateFrom: "2026-12-02", dateTo: null });
  });
  it("forces all campaign types and channels", async () => {
    expect(await campaignReadScope(outOfScope)).toMatchObject({ campaignType: "all", channel: "all" });
  });
  it("leaves a lapsed session unscoped instead of blocking the read", async () => {
    mocks.cookie.mockReturnValue(undefined);
    expect(await campaignReadScope(outOfScope)).toEqual(outOfScope);
  });
  it("leaves an invalid signed credential unscoped instead of blocking the read", async () => {
    mocks.cookie.mockReturnValue("forged");
    expect(await campaignReadScope(outOfScope)).toEqual(outOfScope);
  });
  it("leaves an inactive registry account unscoped instead of blocking the read", async () => {
    mocks.actor.mockResolvedValue({ data: { role: "voicera", active: false }, error: null });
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
      expect(call[1]).toMatchObject({ _state: "KA", _date_from: "2026-12-02", _date_to: null, _campaign_type: "all", _channel: "all" });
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
    const chain = query({ data: [], error: null });
    mocks.query.mockReturnValue(chain);
    expect(await fetchAllReviewedCallIds({ data: { program: "dkb" } })).toEqual([]);
    expect(chain.eq).toHaveBeenCalledWith("program", "kkb");
    expect(chain.eq).toHaveBeenCalledWith("city_campaign", "Hubli-Dharwad");
    expect(chain.gte).toHaveBeenCalledWith("campaign_date", "2026-12-02");
    expect(mocks.sheet).not.toHaveBeenCalled();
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
    const first = query({ data: [], error: null });
    const second = query({ data: [{ call_transcript: "test transcript", call_summary: "test summary", call_recording_url: "test recording" }], error: null });
    mocks.master.mockReturnValueOnce(first).mockReturnValueOnce(second);
    expect(await fetchCallDetail({ data: { dataset: "kkb", callId: "ka-call" } })).toEqual({ call_transcript: "test transcript", final_summary: "test summary", call_recording_url: "test recording", effectiveTab: "ka_master" });
    expect(first.eq).toHaveBeenCalledWith("call_id", "ka-call");
    expect(second.eq).toHaveBeenCalledWith("raya_call_id", "ka-call");
    expect(mocks.sheet).not.toHaveBeenCalled();
  });
});