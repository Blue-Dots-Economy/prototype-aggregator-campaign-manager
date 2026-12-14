import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ admin: vi.fn(), session: vi.fn(), raya: vi.fn(), pilot: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (value: unknown) => value;
  const builder = {
    inputValidator: (fn: typeof validate) => { validate = fn; return builder; },
    handler: (fn: (input: { data: unknown }) => unknown) => async (input: { data: unknown }) => fn({ data: validate(input.data) }),
  };
  return builder;
} }));
vi.mock("./write-auth.server", () => ({ requireAdmin: mocks.admin, requireSessionRead: mocks.session, requirePilot: mocks.pilot }));
vi.mock("./raya-api", () => ({ rayaFetch: mocks.raya }));

import {
  addDoNotCallFn, buildNowFn, editItemFn, listDoNotCallFn, rejectPlanFn,
  removeDoNotCallFn, setAutopilotSettingsFn,
} from "./autopilot.functions";
import { buildAutopilotPlans } from "./autopilot/plan.server";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockRejectedValue(new Error("Unauthorized"));
  mocks.pilot.mockResolvedValue("gaurav.khandelwal@ekstepplus.org");
  mocks.raya.mockImplementation(() => { throw new Error("Phase A must not call Raya"); });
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

  it("refuses every Autopilot call from a login other than the pilot", async () => {
    mocks.pilot.mockRejectedValue(new Error("Unauthorized"));
    mocks.admin.mockResolvedValue("other.admin@example.invalid");
    await expect(buildNowFn({ data: {} } as never)).rejects.toThrow("Unauthorized");
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it("keeps Raya calls and batch endpoints out of every Phase A source file", () => {
    const roots = ["src/lib/autopilot", "src/components/autopilot"];
    const files = ["src/lib/autopilot.functions.ts", "src/routes/api.public/cron.autopilot.ts"];
    for (const root of roots) {
      for (const entry of readdirSync(root, { withFileTypes: true, recursive: true })) {
        if (!entry.isFile() || !/\.tsx?$/.test(entry.name) || entry.name.endsWith(".test.ts")) continue;
        files.push(join(entry.parentPath, entry.name));
      }
    }
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/rayaFetch|rayaCreateBatch|rayaStartBatch|rayaUpdateBatch/);
      expect(source, file).not.toMatch(/["'`]\/batch/);
    }
  });

  it("refuses a late build without calling Raya", async () => {
    await expect(buildAutopilotPlans("2026-12-14", { now: () => new Date("2026-12-14T11:15:01Z"), master: null, refresh: false })).rejects.toThrow("16:45");
    expect(mocks.raya).not.toHaveBeenCalled();
  });
});
