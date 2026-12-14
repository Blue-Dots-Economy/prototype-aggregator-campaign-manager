import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
const mocks = vi.hoisted(() => ({ cookie: vi.fn(), actor: vi.fn(), reviewer: vi.fn(), rpc: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: mocks.cookie }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (x: unknown) => x;
  const builder = {
    inputValidator: (fn: typeof validate) => { validate = fn; return builder; },
    handler: (fn: (input: { data: unknown }) => unknown) => async (input: { data: unknown }) => fn({ data: validate(input.data) }),
  };
  return builder;
} }));
vi.mock("./db.server", () => ({
  sbForAuth: () => ({ from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: table === "app_users" ? mocks.actor : mocks.reviewer }) }) }) }),
  sbFor: () => ({ rpc: mocks.rpc }),
}));
import { campaignIssuesFn, campaignReportFn, doctorFn, issuesFn, runIssuesBackfillFn, setIssueStatusFn } from "./bot-doctor.functions";

const secret = "bot-doctor-test-only-signing-secret";
async function signed(role = "admin") {
  mocks.actor.mockResolvedValue({ data: { role, active: true }, error: null });
  const token = await new SignJWT({ email: "gaurav.khandelwal@ekstepplus.org" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(secret));
  mocks.cookie.mockImplementation((name: string) => name === "bd_session" ? token : undefined);
}
beforeEach(async () => {
  vi.resetAllMocks(); vi.stubEnv("BD_SESSION_SECRET", secret); await signed();
  mocks.rpc.mockResolvedValue({ data: [], error: null });
});

describe("Bot Doctor function authorization", () => {
  for (const [name, fn, data] of [
    ["doctor", doctorFn, {}], ["issues", issuesFn, {}], ["campaign report", campaignReportFn, {}],
    ["campaign issues", campaignIssuesFn, { batchId: "batch-1" }],
  ] as const) it(`${name} rejects a read without bd_session`, async () => {
    mocks.cookie.mockReturnValue(undefined);
    await expect(fn({ data } as never)).rejects.toThrow("sign in");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rejects roles outside admin, jfc and jfc_readonly", async () => {
    await signed("voicera");
    await expect(doctorFn({ data: {} })).rejects.toThrow("Unauthorized");
  });
  it("rejects a non-admin status edit", async () => {
    await signed("jfc");
    await expect(setIssueStatusFn({ data: { signature: "echo", agent: "KKB Hindi", status: "new" } })).rejects.toThrow("Unauthorized");
  });
  it("rejects a non-admin backfill", async () => {
    await signed("jfc_readonly");
    await expect(runIssuesBackfillFn({ data: {} } as never)).rejects.toThrow("Unauthorized");
  });
});

describe("Bot Doctor status validation", () => {
  const valid = { signature: "echo", agent: "KKB Hindi", status: "new" as const };
  for (const [label, input] of [
    ["bad signature", { ...valid, signature: "bad signature!" }],
    ["future fix day", { ...valid, status: "fix_shipped", fixedOn: "2999-01-01" }],
    ["long ref", { ...valid, ref: "x".repeat(21) }],
  ] as const) it(`rejects ${label}`, async () => {
    await expect(setIssueStatusFn({ data: input })).rejects.toThrow();
  });
  it("rejects an unknown bot", async () => {
    await expect(setIssueStatusFn({ data: valid })).rejects.toThrow("Unknown bot");
  });
});
