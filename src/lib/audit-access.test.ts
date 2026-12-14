import { beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ launch: vi.fn(), admin: vi.fn(), read: vi.fn(), raya: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn }; return builder;
} }));
vi.mock("./write-auth.server", () => ({ requireLaunch: auth.launch, requireAdmin: auth.admin, requireSessionRead: auth.read }));
vi.mock("./raya-api", async (original) => ({ ...await original<typeof import("./raya-api")>(), rayaFetch: auth.raya }));
import { rayaCreateBatch, rayaStartBatch, rayaInitiateCall, rayaUpdateBatch, rayaStopBatch, rayaGetBatchContacts } from "./raya.functions";
import { getBatchLiveDetail } from "./raya-live.functions";
import * as master from "./master-cohort.functions";
import { recordLaunchedBatch } from "./launched-batches.functions";
import { setExportTarget } from "./raya-export.functions";
import { requireAutopilotRead } from "./autopilot/access.server";
beforeEach(() => { vi.resetAllMocks(); auth.launch.mockRejectedValue(new Error("Unauthorized")); auth.admin.mockRejectedValue(new Error("Unauthorized")); });
describe("audit endpoint access", () => {
  for (const [name, fn, data] of [
    ["create", rayaCreateBatch, { agentId: "a", batchName: "b", contacts: [] }],
    ["start", rayaStartBatch, { batchId: "b" }],
    ["initiate", rayaInitiateCall, { agentId: "a", toNumber: "9876543210" }],
    ["update", rayaUpdateBatch, { batchId: "b" }],
    ["stop", rayaStopBatch, { batchId: "b" }],
    ["master create", master.createMasterBatch, { agentId: "a", batchName: "b", filters: { program: "kkb" } }],
    ["record", recordLaunchedBatch, { batchId: "b", program: "kkb" }],
    ["contacts", rayaGetBatchContacts, { batchId: "b" }],
    ["live detail", getBatchLiveDetail, { batchId: "b" }],
  ] as const) it(`${name} requires launch access before data or calls`, async () => {
    await expect(fn({ data } as never)).rejects.toThrow("Unauthorized");
    expect(auth.launch).toHaveBeenCalledOnce(); expect(auth.raya).not.toHaveBeenCalled();
  });
  it("export target settings require admin", async () => {
    await expect(setExportTarget({ data: { program: "kkb", sheetUrlOrId: "invalid" } })).rejects.toThrow("Unauthorized");
    expect(auth.admin).toHaveBeenCalledOnce();
  });
  it("Autopilot read denies non-admin before any registry read", async () => {
    await expect(requireAutopilotRead()).rejects.toThrow("Unauthorized");
    expect(auth.admin).toHaveBeenCalledOnce(); expect(auth.read).not.toHaveBeenCalled();
  });
  it("no longer exposes the unbounded private master resolver", () => {
    expect(master).not.toHaveProperty("resolveMasterCohort");
  });
});
