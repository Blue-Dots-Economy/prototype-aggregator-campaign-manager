import { beforeEach, describe, expect, it, vi } from "vitest";
import { botDoctorSecretRejection } from "./run.server";
import { scanCallIssues, transcriptOf } from "./scan.server";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), details: vi.fn() }));
const client = {
  rpc: mocks.rpc,
  from: (table: string) => {
    if (table !== "raya_call_details") throw new Error(`Unexpected table ${table}`);
    return { select: () => ({ in: mocks.details }) };
  },
} as never;

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe("Bot Doctor scan", () => {
  it("stores findings and steps, and marks an unparseable transcript scanned", async () => {
    const rows = [
      { call_id: "one", agent: "KKB Hindi", day: "2026-12-13", batch_id: "b1" },
      { call_id: "two", agent: "KKB Hindi", day: "2026-12-13", batch_id: "b1" },
    ];
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "bot_doctor_scan_queue") return { data: rows, error: null };
      if (name === "bot_doctor_save_scan") return { data: null, error: null };
      throw new Error(name);
    });
    mocks.details.mockResolvedValue({ data: [
      { call_id: "one", outputs: {}, transcript: [
        { role: "user", content: "yes" },
        { role: "assistant", content: "", tool_calls: [{ id: "t1", function: { name: "apply_job", arguments: "{}" } }] },
        { role: "tool", tool_call_id: "t1", content: "[Error: apply_job failed (HTTP 422)] {'code': 'ACTION_LIMIT_REACHED'}" },
      ] },
      { call_id: "two", outputs: {}, transcript: "not json" },
    ], error: null });
    const result = await scanCallIssues({ client, limit: 400, deadline: Date.now() + 1000, agents: ["KKB Hindi"], today: "2026-12-14" });
    expect(result).toEqual({ scanned: 2, findings: 1, more: false });
    const save = mocks.rpc.mock.calls.find(([name]) => name === "bot_doctor_save_scan")?.[1];
    expect(save.p_ids).toEqual(["one", "two"]);
    expect(save.p_findings.map((f: { signature: string }) => f.signature)).toEqual(["tool_error:apply_job:422:ACTION_LIMIT_REACHED"]);
    expect(save.p_steps).toHaveLength(1);
    expect(save.p_steps[0].call_id).toBe("one");
  });

  it("accepts JSON strings, JSONB arrays and wrapped transcripts", () => {
    const messages = [{ role: "assistant", content: "hello" }];
    expect(transcriptOf(JSON.stringify(messages))).toEqual(messages);
    expect(transcriptOf(messages)).toEqual(messages);
    expect(transcriptOf({ call_transcript: messages })).toEqual(messages);
    expect(transcriptOf({ nope: [] })).toBeNull();
  });
});

describe("Bot Doctor scheduler secret", () => {
  it("refuses an unset secret and a wrong x-cron-secret", async () => {
    const none = async () => null;
    expect((await botDoctorSecretRejection(new Request("https://example.com", { method: "POST" }), none))?.status).toBe(503);
    vi.stubEnv("BOT_DOCTOR_SECRET", "expected-secret");
    expect((await botDoctorSecretRejection(new Request("https://example.com", { method: "POST", headers: { "x-cron-secret": "wrong" } }), none))?.status).toBe(401);
    expect(await botDoctorSecretRejection(new Request("https://example.com", { method: "POST", headers: { "x-cron-secret": "expected-secret" } }), none)).toBeNull();
  });
});
