import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ rpc: vi.fn(), issue: vi.fn(), hash: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ inputValidator: () => ({ handler: (fn: unknown) => fn }) }),
}));
vi.mock("@/lib/db.server", () => ({ sbForAuth: () => ({ rpc: m.rpc, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: m.hash }) }) }) }) }));
vi.mock("./blue-dots-auth.server", () => ({ issueBlueDotsSession: m.issue }));
import { resolveLogin } from "./reviewers.functions";

const login = (email = "someone@example.org") => (resolveLogin as unknown as (a: { data: { email: string; password: string } }) => Promise<{ role: string | null }>)({ data: { email, password: "x" } });

describe("resolveLogin", () => {
  beforeEach(() => { m.rpc.mockReset(); m.issue.mockReset(); vi.spyOn(console, "error").mockImplementation(() => {}); });
  it("refuses an unknown login", async () => {
    m.rpc.mockResolvedValue({ data: [], error: null });
    expect(await login()).toEqual({ role: null });
  });
  it("reports an outage instead of a wrong password", async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    await expect(login()).rejects.toThrow("not available");
    m.rpc.mockRejectedValue(new Error("network"));
    await expect(login()).rejects.toThrow("not available");
  });
  it("gives no session while the password is one someone else chose", async () => {
    m.rpc.mockResolvedValue({ data: [{ role: "samadhan", node_type: "Temporary password" }], error: null });
    expect(await login()).toEqual({ role: null, mustSetPassword: true });
    expect(m.issue).not.toHaveBeenCalled();
    // Only Samadhan logins use the mark; the same text on another role changes nothing.
    m.rpc.mockResolvedValue({ data: [{ role: "owner", node_type: "Temporary password" }], error: null });
    expect((await login()).role).toBe("owner");
  });
  it("asks Ashish and Anurag to create a password while they have none", async () => {
    m.rpc.mockResolvedValue({ data: [{ role: "samadhan" }], error: null });
    for (const email of ["Ashish@samadhan.group", "anurag@samadhan.group"]) {
      m.hash.mockResolvedValue({ data: { password_hash: null }, error: null });
      expect(await login(email)).toEqual({ role: null, mustCreatePassword: true });
      m.hash.mockResolvedValue({ data: null, error: { message: "down" } });
      await expect(login(email)).rejects.toThrow("not available");
      expect(m.issue).not.toHaveBeenCalled();
      m.hash.mockResolvedValue({ data: { password_hash: "HASH" }, error: null });
      expect((await login(email)).role).toBe("samadhan");
      m.issue.mockReset();
    }
  });
  it("signs in a known login", async () => {
    m.rpc.mockResolvedValue({ data: [{ role: "samadhan" }], error: null });
    expect((await login()).role).toBe("samadhan");
    expect(m.issue).toHaveBeenCalledOnce();
  });
});
