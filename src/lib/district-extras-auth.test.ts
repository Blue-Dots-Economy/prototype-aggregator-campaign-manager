import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ scope: vi.fn(), load: vi.fn(), owner: vi.fn(), records: vi.fn(), top: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const fn = { validator: (d: unknown) => d, inputValidator(v: (d: unknown) => unknown) { fn.validator = v; return fn; }, handler(h: (a: { data: unknown }) => unknown) { return async (a: { data: unknown }) => h({ data: fn.validator(a.data) }); } };
    return fn;
  },
}));
vi.mock("./blue-dots-auth.server", () => ({ blueDotsScope: mocks.scope }));
vi.mock("./district-extras.server", () => ({ loadDistrictExtras: mocks.load, ownerArms: mocks.owner, loadNumberRecords: mocks.records, loadTopJobs: mocks.top }));

import { fetchDistrictExtras } from "./district-extras.functions";
const call = (data: object) => (fetchDistrictExtras as unknown as (a: { data: object }) => Promise<unknown>)({ data });
const areaOfLastCall = () => mocks.load.mock.calls.at(-1)?.[2];

beforeEach(() => { vi.clearAllMocks(); mocks.load.mockResolvedValue({}); mocks.owner.mockResolvedValue(["arm-1", "arm-2"]); });

describe("fetchDistrictExtras scope", () => {
  it("limits an owner to the arms of the organisation blueDotsScope pins", async () => {
    mocks.scope.mockResolvedValue({ instance: "UP", aggregatorId: "org-a" });
    await call({ instance: "UP" });
    expect(mocks.owner).toHaveBeenCalledWith("UP", "org-a");
    expect(areaOfLastCall()).toEqual(["arm-1", "arm-2"]);
  });
  it("limits a coordinator to its own arm", async () => {
    mocks.scope.mockResolvedValue({ instance: "UP", coordinatorId: "arm-9", aggregatorId: null });
    await call({ instance: "UP" });
    expect(areaOfLastCall()).toEqual(["arm-9"]);
    expect(mocks.owner).not.toHaveBeenCalled();
  });
  it("passes a JFC area through and leaves district roles unlimited", async () => {
    mocks.scope.mockResolvedValue({ instance: "UP", areaCoords: ["gzb-1"] });
    await call({ instance: "UP" });
    expect(areaOfLastCall()).toEqual(["gzb-1"]);
    mocks.scope.mockResolvedValue({ instance: "KA" });
    await call({ instance: "KA" });
    expect(areaOfLastCall()).toBeUndefined();
  });
  it("an owner with no arms gets an empty area, never the whole district", async () => {
    mocks.owner.mockResolvedValue([]);
    mocks.scope.mockResolvedValue({ instance: "UP", aggregatorId: "org-x" });
    await call({ instance: "UP" });
    expect(areaOfLastCall()).toEqual([]);
  });
  it("rejects a bad instance before any scope check", async () => {
    await expect(call({ instance: "XX" })).rejects.toThrow("Invalid scope");
    expect(mocks.scope).not.toHaveBeenCalled();
  });
});

describe("fetchNumberRecords scope", () => {
  it("uses the same area as the counts and rejects unknown numbers", async () => {
    const { fetchNumberRecords } = await import("./district-extras.functions");
    const rec = (data: object) => (fetchNumberRecords as unknown as (a: { data: object }) => Promise<unknown>)({ data });
    mocks.scope.mockResolvedValue({ instance: "UP", coordinatorId: "arm-9", aggregatorId: null });
    await rec({ instance: "UP", metric: "seekers", ids: ["arm-1"] });
    expect(mocks.records).toHaveBeenCalledWith("UP", "seekers", expect.anything(), ["arm-9"], ["arm-1"], false, null, null);
    await rec({ instance: "UP", metric: "seekers", ids: ["q1"], byQr: true, within: ["arm-1"] });
    expect(mocks.records).toHaveBeenLastCalledWith("UP", "seekers", expect.anything(), ["arm-9"], ["q1"], true, ["arm-1"], null);
    await expect(rec({ instance: "UP", metric: "seekers", within: [""] })).rejects.toThrow("Invalid rows");
    await expect(rec({ instance: "UP", metric: "phones" })).rejects.toThrow("Invalid number");
  });
});

describe("fetchTopJobs scope", () => {
  const top = async (data: object) => { const { fetchTopJobs } = await import("./district-extras.functions"); return (fetchTopJobs as unknown as (a: { data: object }) => Promise<unknown>)({ data }); };
  const areaOfTop = () => mocks.top.mock.calls.at(-1)?.[2];
  it("narrows to the picked coordinators inside the login's own area, never outside it", async () => {
    mocks.scope.mockResolvedValue({ instance: "UP", areaCoords: ["gzb-1", "gzb-2"] });
    await top({ instance: "UP", ids: ["gzb-2", "lko-9"] });
    expect(areaOfTop()).toEqual(["gzb-2"]);
  });
  it("an unlimited login gets exactly the picked coordinators", async () => {
    mocks.scope.mockResolvedValue({ instance: "UP" });
    await top({ instance: "UP", ids: ["a", "b"], source: "qr" });
    expect(areaOfTop()).toEqual(["a", "b"]);
    expect(mocks.top.mock.calls.at(-1)?.[1]).toMatchObject({ source: "qr" });
  });
  it("rejects missing or bad ids before any scope check", async () => {
    await expect(top({ instance: "UP" })).rejects.toThrow("Invalid rows");
    await expect(top({ instance: "UP", ids: [""] })).rejects.toThrow("Invalid rows");
    expect(mocks.scope).not.toHaveBeenCalled();
  });
});
