import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ scope: vi.fn(), owner: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const fn = { validator: (d: unknown) => d, inputValidator(v: (d: unknown) => unknown) { fn.validator = v; return fn; }, handler(h: (a: { data: unknown }) => unknown) { return async (a: { data: unknown }) => h({ data: fn.validator(a.data) }); } };
    return fn;
  },
}));
vi.mock("./blue-dots-auth.server", () => ({ blueDotsScope: mocks.scope }));
vi.mock("./district-extras.server", () => ({ ownerCoordDistricts: mocks.owner }));

import { fetchOwnerCoordDistricts } from "./district-extras.functions";
const call = (data: object) => (fetchOwnerCoordDistricts as unknown as (a: { data: object }) => Promise<Record<string, string>>)({ data });

beforeEach(() => { vi.clearAllMocks(); mocks.owner.mockResolvedValue({ "arm-1": "Lucknow" }); });

describe("fetchOwnerCoordDistricts", () => {
  it("reads the organisation blueDotsScope pins, not the one the client names", async () => {
    mocks.scope.mockResolvedValue({ instance: "UP", aggregatorId: "org-a" });
    await expect(call({ instance: "UP", aggregatorId: "org-b" })).resolves.toEqual({ "arm-1": "Lucknow" });
    expect(mocks.owner).toHaveBeenCalledWith("UP", "org-a");
  });
  it("refuses coordinator, area-limited and district-wide logins", async () => {
    for (const scoped of [{ instance: "UP", coordinatorId: "arm-1", aggregatorId: null }, { instance: "UP", aggregatorId: "org-a", areaCoords: ["arm-1"] }, { instance: "UP" }]) {
      mocks.scope.mockResolvedValue(scoped);
      await expect(call({ instance: "UP" })).rejects.toThrow("Unauthorized");
    }
    expect(mocks.owner).not.toHaveBeenCalled();
  });
  it("rejects a bad instance before any scope check", async () => {
    await expect(call({ instance: "XX" })).rejects.toThrow("Invalid scope");
    expect(mocks.scope).not.toHaveBeenCalled();
  });
});
