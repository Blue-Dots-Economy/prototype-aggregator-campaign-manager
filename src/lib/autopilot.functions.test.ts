import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ admin: vi.fn(), session: vi.fn(), raya: vi.fn(), pilot: vi.fn(), launch: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createMiddleware: () => ({ server: (fn: unknown) => fn }),
  createServerFn: () => {
    let validate = (value: unknown) => value;
    const middlewares: Array<(input: { next: (options: { context: Record<string, unknown> }) => void }) => unknown> = [];
    const builder = {
      middleware: (items: typeof middlewares) => { middlewares.push(...items); return builder; },
      inputValidator: (fn: typeof validate) => { validate = fn; return builder; },
      handler: (fn: (input: { data: unknown; context: Record<string, unknown> }) => unknown) => async (input: { data: unknown }) => {
        const context: Record<string, unknown> = {};
        for (const middleware of middlewares) await middleware({ next: (options) => { Object.assign(context, options.context); } });
        return fn({ data: validate(input.data), context });
      },
    };
    return builder;
  },
}));
vi.mock("./write-auth.server", () => ({ requireAdmin: mocks.admin, requireSessionRead: mocks.session, requirePilot: mocks.pilot, requireLaunch: mocks.launch }));
vi.mock("./raya-api", () => ({ rayaFetch: mocks.raya }));

import {
  addDoNotCallFn, approvePlanFn, buildNowFn, editItemFn, listDoNotCallFn, previewApprovalFn, rejectPlanFn,
  removeDoNotCallFn, setAutopilotSettingsFn,
} from "./autopilot.functions";
import { buildAutopilotPlans } from "./autopilot/plan.server";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockRejectedValue(new Error("Unauthorized"));
  mocks.launch.mockRejectedValue(new Error("Unauthorized"));
  mocks.pilot.mockResolvedValue("gaurav.khandelwal@ekstepplus.org");
  mocks.raya.mockImplementation(() => { throw new Error("Unexpected Raya call in a draft-only test"); });
});

describe("Autopilot admin function authorization and Raya isolation", () => {
  for (const [name, fn, data] of [
    ["build", buildNowFn, {}],
    ["edit", editItemFn, { itemId: 1, people: 0 }],
    ["reject", rejectPlanFn, { planId: 1 }],
    ["settings", setAutopilotSettingsFn, []],
    ["DNC list", listDoNotCallFn, {}],
    ["DNC add", addDoNotCallFn, { phone: "9876543210" }],
    ["DNC remove", removeDoNotCallFn, { phone: "9876543210" }],
  ] as const) it(`${name} rejects a non-admin before any data or Raya work`, async () => {
    await expect(fn({ data } as never)).rejects.toThrow("Unauthorized");
    expect(mocks.raya).not.toHaveBeenCalled();
  });

  for (const [name, fn, data] of [
    ["preview", previewApprovalFn, { planId: 1, builtAt: "2026-12-18T10:00:00.000Z" }],
    ["approve", approvePlanFn, { planId: 1, builtAt: "2026-12-18T10:00:00.000Z", confirmation: "Ghaziabad 18 Dec" }],
  ] as const) it(`${name} requires verified launch access before data or Raya work`, async () => {
    await expect(fn({ data } as never)).rejects.toThrow("Unauthorized");
    expect(mocks.launch).toHaveBeenCalledOnce();
    expect(mocks.raya).not.toHaveBeenCalled();
  });

  it.each([
    ["preview", previewApprovalFn, { planId: 1, builtAt: "2026-12-18T10:00:00.000Z" }],
    ["approve", approvePlanFn, { planId: 1, builtAt: "2026-12-18T10:00:00.000Z", confirmation: "Ghaziabad 18 Dec" }],
  ] as const)("refuses a non-pilot admin before %s launch authorization or data work", async (_name, fn, data) => {
    mocks.pilot.mockRejectedValue(new Error("Unauthorized"));
    mocks.launch.mockResolvedValue("other.admin@example.invalid");
    await expect(fn({ data } as never)).rejects.toThrow("Unauthorized");
    expect(mocks.pilot).toHaveBeenCalledOnce();
    expect(mocks.launch).not.toHaveBeenCalled();
    expect(mocks.raya).not.toHaveBeenCalled();
  });

  it("refuses every Autopilot call from a login other than the pilot", async () => {
    mocks.pilot.mockRejectedValue(new Error("Unauthorized"));
    mocks.admin.mockResolvedValue("other.admin@example.invalid");
    await expect(buildNowFn({ data: {} } as never)).rejects.toThrow("Unauthorized");
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it("keeps direct Raya calls and batch endpoints out of draft, read and cron source files", () => {
    const roots = ["src/lib/autopilot", "src/components/autopilot"];
    const files = ["src/lib/autopilot.functions.ts", "src/routes/api.public/cron.autopilot.ts"];
    for (const root of roots) {
      for (const entry of readdirSync(root, { withFileTypes: true, recursive: true })) {
        if (!entry.isFile() || !/\.tsx?$/.test(entry.name) || entry.name.endsWith(".test.ts") || entry.name === "approval.server.ts") continue;
        files.push(join(entry.parentPath, entry.name));
      }
    }
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/rayaFetch|rayaCreateBatch|rayaStartBatch|rayaUpdateBatch/);
      expect(source, file).not.toMatch(/["'`]\/batch/);
    }
    const approval = readFileSync("src/lib/autopilot/approval.server.ts", "utf8");
    expect(approval).toContain("createRayaBatch");
    expect(approval).toContain("startRayaBatch");
    expect(approval).toContain("saveLaunchedBatch");
    expect(approval).not.toContain("rayaFetch");
    expect(approval).not.toContain("createServerFn");
  });

  it("refuses a late build without calling Raya", async () => {
    await expect(buildAutopilotPlans("2026-12-14", { now: () => new Date("2026-12-14T11:15:01Z"), master: null, refresh: false })).rejects.toThrow("16:45");
    expect(mocks.raya).not.toHaveBeenCalled();
  });
});
