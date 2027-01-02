import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ actor: vi.fn(), verify: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: vi.fn(() => "signed"), setCookie: vi.fn() }));
vi.mock("jose", () => ({ SignJWT: vi.fn(), jwtVerify: mocks.verify }));
vi.mock("./db.server", () => ({
  upProjectEnv: () => ({ url: "https://source.example.invalid", key: "test-only" }),
  sbForAuth: () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.actor }) }) }) }) }),
}));
vi.mock("./district-extras.server", () => ({ jfcAreaCoords: async () => new Set(["c_gzb"]) }));

import { blueDotsScope } from "./blue-dots-auth.server";

const as = (email: string, role: string, district: string) => {
  mocks.verify.mockResolvedValue({ payload: { email } });
  mocks.actor.mockResolvedValue({ data: { role, district, node_name: null, active: true }, error: null });
};
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("BD_SESSION_SECRET", "pilot-scope-test-secret"); });

describe("People & Jobs: Karnataka for the Results pilot login only", () => {
  it("lets the Results pilot login read Karnataka and all of UP", async () => {
    as("gaurav.khandelwal@ekstepplus.org", "jfc", "Ghaziabad");
    expect(await blueDotsScope({ instance: "KA" })).toEqual({ instance: "KA" });
    expect(await blueDotsScope({ instance: "UP" })).toEqual({ instance: "UP" });
  });
  it("keeps Samadhan and UP JFC logins out of Karnataka", async () => {
    as("someone@samadhan.example.invalid", "samadhan", "Ghaziabad");
    await expect(blueDotsScope({ instance: "KA" })).rejects.toThrow("Unauthorized district");
    as("jfc@example.invalid", "jfc", "Ghaziabad");
    await expect(blueDotsScope({ instance: "KA" })).rejects.toThrow("Unauthorized district");
    expect(await blueDotsScope({ instance: "UP" })).toEqual({ instance: "UP", areaCoords: ["c_gzb"] });
  });
});
