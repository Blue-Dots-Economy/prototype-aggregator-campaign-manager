import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ scope: vi.fn(), sheet: vi.fn(), detail: vi.fn(), query: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => { const b = { inputValidator: () => b, handler: (fn: unknown) => fn }; return b; } }));
vi.mock("./write-auth.server", () => ({ requireSessionRead: async () => "voicera@example.com" }));
vi.mock("./blue-dots-auth.server", () => ({ campaignReadScope: mocks.scope }));
vi.mock("./db.server", () => ({ sbFor: () => ({ from: () => ({ select: () => ({ eq: (_key: string, value: unknown) => { mocks.query(value); return { eq: async () => ({ data: [{ id: "s", name: "sheet", sheet_id: "sheet" }], error: null }) }; } }), update: () => ({ eq: async () => ({ error: null }) }) }) }) }));
vi.mock("./sheets.server", () => ({ readSheet: mocks.sheet, getCallDetail: mocks.detail, assertConfiguredSyncTab: () => {} }));
import { fetchProgramRows, getCallDetailFn } from "./connections.functions";
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "test");
  mocks.scope.mockImplementation(async (input) => ({ ...input, program: "kkb", state: "KA", cityCampaign: "Hubli-Dharwad", dateFrom: "2026-12-02", dateTo: null }));
  mocks.sheet.mockResolvedValue({ headers: ["call_id", "city_campaign", "campaign_date", "jobs_recommended"], rows: [
    ["allowed", "Hubli-Dharwad", "2026-12-02", '[{"job_id":"j1"}]'], ["other", "Ghaziabad", "2026-12-02", "[]"], ["old", "Hubli-Dharwad", "2026-12-01", "[]"],
  ], effectiveTab: "tab" });
  mocks.detail.mockResolvedValue({ call_transcript: "private detail, call me on 9876543210", final_summary: "", call_recording_url: "", effectiveTab: "" });
});
describe("legacy sheet campaign scope", () => {
  it("scopes program, city and start date and preserves job objects", async () => {
    const result = await fetchProgramRows({ data: { program: "dkb" } });
    expect(mocks.scope).toHaveBeenCalledWith({ program: "dkb" }); expect(mocks.query).toHaveBeenCalledWith("kkb");
    expect(result.rows.map((row) => row.call_id)).toEqual(["allowed"]);
    expect(result.rows[0]?.jobs_recommended).toEqual([{ job_id: "j1" }]);
  });
  it.each(["other", "old", "missing"])("blocks %s detail before reading the transcript", async (call_id) => {
    expect(await getCallDetailFn({ data: { program: "dkb", call_id } })).toMatchObject({ ok: false });
    expect(mocks.detail).not.toHaveBeenCalled();
  });
  it("returns only an allowed scoped detail", async () => {
    const allowed = await getCallDetailFn({ data: { program: "kkb", call_id: "allowed" } });
    expect(allowed).toMatchObject({ ok: true });
    expect(JSON.stringify(allowed)).not.toContain("9876543210");
    expect(mocks.detail).toHaveBeenCalledWith("sheet", undefined, "allowed");
  });
});
