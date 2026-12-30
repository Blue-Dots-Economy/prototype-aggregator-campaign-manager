import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ detail: vi.fn(), connectionsError: null as { message: string } | null, order: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const b = { inputValidator: () => b, handler: (fn: unknown) => fn }; return b;
} }));
vi.mock("./blue-dots-auth.server", () => ({ campaignReadScope: async (data: unknown) => data }));
vi.mock("./sheets.server", () => ({ getCallDetail: m.detail }));
vi.mock("@/lib/db.server", () => ({ usesSecondProject: () => false, upProjectEnv: () => ({}), sbForRead: () => ({ from: (table: string) => {
  const q = {
    select: () => q, eq: () => q, limit: () => q,
    order: (...args: unknown[]) => { if (table === "sheet_connections") m.order(...args); return q; },
    maybeSingle: async () => ({ data: { channel: "inbound", data: {} }, error: null }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({
      data: table === "sheet_connections" ? [
        { sheet_id: "early-out", tab_name: "Calls", channel: "outbound" },
        { sheet_id: "first-in", tab_name: "Calls", channel: "inbound" },
        { sheet_id: "second-in", tab_name: "Calls", channel: "inbound" },
      ] : [], error: table === "sheet_connections" ? m.connectionsError : null,
    }).then(resolve),
  }; return q;
} }) }));
import { fetchCallDetail } from "./review.functions";
beforeEach(() => { vi.clearAllMocks(); m.connectionsError = null; });
describe("transcript sheet fallback", () => {
  it("tries every enabled sheet, matching channel first in creation order", async () => {
    m.detail.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("read failed"))
      .mockResolvedValueOnce({ call_transcript: "Found", final_summary: "", call_recording_url: "" });
    await expect(fetchCallDetail({ data: { dataset: "dkb", callId: "call" } })).resolves.toMatchObject({ call_transcript: "Found" });
    expect(m.detail.mock.calls.map((c) => c[0])).toEqual(["first-in", "second-in", "early-out"]);
    expect(m.order).toHaveBeenCalledWith("created_at", { ascending: true });
  });
  it("reports a failed sheet when no other sheet has the transcript", async () => {
    m.detail.mockRejectedValueOnce(new Error("read failed")).mockResolvedValue(null);
    await expect(fetchCallDetail({ data: { dataset: "dkb", callId: "call" } })).rejects.toThrow("Could not read one or more transcript sheets");
    expect(m.detail).toHaveBeenCalledTimes(3);
  });
  it("does not turn connection lookup errors into missing transcripts", async () => {
    m.connectionsError = { message: "lookup failed" };
    await expect(fetchCallDetail({ data: { dataset: "dkb", callId: "call" } })).rejects.toThrow("lookup failed");
    expect(m.detail).not.toHaveBeenCalled();
  });
});
