import { beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ launch: vi.fn(), admin: vi.fn(), read: vi.fn(), raya: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn }; return builder;
} }));
vi.mock("./write-auth.server", () => ({ requireLaunch: auth.launch, requireAdmin: auth.admin, requireSessionRead: auth.read }));
vi.mock("./raya-api", async (original) => ({ ...await original<typeof import("./raya-api")>(), rayaFetch: auth.raya }));
import { rayaCreateBatch, rayaStartBatch, rayaInitiateCall, rayaStopBatch, rayaGetBatchContacts } from "./raya.functions";
import { getBatchLiveDetail } from "./raya-live.functions";
import * as master from "./master-cohort.functions";
import { recordLaunchedBatch } from "./launched-batches.functions";
import { dispatchVoiceCampaign, sendEmailCampaign, requestPiiExport, getCampaignJob, listCampaignJobs, getCoordinatorSession } from "./campaign-manager.functions";
import { setExportTarget } from "./raya-export.functions";
import { loadAgent } from "./agents.functions";
beforeEach(() => { vi.resetAllMocks(); auth.launch.mockRejectedValue(new Error("Unauthorized")); auth.admin.mockRejectedValue(new Error("Unauthorized")); });
describe("audit endpoint access", () => {
  for (const [name, fn, data] of [
    ["create", rayaCreateBatch, { agentId: "a", batchName: "b", contacts: [] }],
    ["start", rayaStartBatch, { batchId: "b" }],
    ["initiate", rayaInitiateCall, { agentId: "a", toNumber: "9876543210" }],
    ["master create", master.createMasterBatch, { agentId: "a", batchName: "b", filters: { program: "kkb" } }],
    ["record", recordLaunchedBatch, { batchId: "b", program: "kkb" }],
    ["voice campaign", dispatchVoiceCampaign, { itemIds: ["i"], content: { agent_id: "a" } }],
    ["email campaign", sendEmailCampaign, { itemIds: ["i"], content: { subject: "s", body_markdown: "b" } }],
    ["pii export", requestPiiExport, { itemIds: ["i"] }],
    ["campaign job", getCampaignJob, { channel: "export", jobId: "j" }],
    ["campaign jobs", listCampaignJobs, { channel: "export" }],
  ] as const) it(`${name} requires admin before data or calls`, async () => {
    await expect(fn({ data } as never)).rejects.toThrow("Unauthorized");
    expect(auth.admin).toHaveBeenCalledOnce();
    expect(auth.launch).not.toHaveBeenCalled();
    expect(auth.raya).not.toHaveBeenCalled();
  });
  for (const [name, fn, data] of [
    ["stop", rayaStopBatch, { batchId: "b" }],
    ["contacts", rayaGetBatchContacts, { batchId: "b" }],
    ["live detail", getBatchLiveDetail, { batchId: "b" }],
  ] as const) it(`${name} keeps launch-role access before data or calls`, async () => {
    await expect(fn({ data } as never)).rejects.toThrow("Unauthorized");
    expect(auth.launch).toHaveBeenCalledOnce();
    expect(auth.admin).not.toHaveBeenCalled();
    expect(auth.raya).not.toHaveBeenCalled();
  });
  it("export target settings require admin", async () => {
    await expect(setExportTarget({ data: { program: "kkb", sheetUrlOrId: "invalid" } })).rejects.toThrow("Unauthorized");
    expect(auth.admin).toHaveBeenCalledOnce();
  });
  it("agent probe requires admin and returns only ok/name", async () => {
    await expect(loadAgent({ data: { agentId: "a" } } as never)).rejects.toThrow("Unauthorized");
    expect(auth.raya).not.toHaveBeenCalled();
    auth.admin.mockResolvedValue("admin@example.com"); auth.raya.mockResolvedValue({ agent: { name: "Bot", secret: "x" } });
    expect(await loadAgent({ data: { agentId: "a" } } as never)).toEqual({ ok: true, name: "Bot" });
  });
  it("coordinator session probe needs a verified session", async () => {
    auth.read.mockRejectedValue(new Error("Please sign in again"));
    await expect((getCoordinatorSession as unknown as () => Promise<unknown>)()).rejects.toThrow("Please sign in again");
  });
  it("no longer exposes the unbounded private master resolver", () => {
    expect(master).not.toHaveProperty("resolveMasterCohort");
  });
});
