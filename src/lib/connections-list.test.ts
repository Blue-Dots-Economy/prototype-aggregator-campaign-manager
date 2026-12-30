import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ email: "", admin: false }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => { const b = { inputValidator: () => b, handler: (fn: unknown) => fn }; return b; } }));
vi.mock("./write-auth.server", () => ({
  requireSessionRead: async () => m.email,
  requireAdmin: async () => { if (!m.admin) throw new Error("Unauthorized"); return m.email; },
  isLegacyEmail: (e: string) => e === "legacy@example.com",
}));
const row = { id: "c1", program: "kkb", name: "Main", sheet_id: "SHEET-ID", tab_name: "Calls", enabled: true, status: "error", row_count: 5, last_synced_at: null, last_error: "raw google error", created_at: "2026-12-01" };
vi.mock("@/lib/db.server", () => ({ sbFor: () => ({ from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [row], error: null }) }) }) }) }) }));
import { listConnections } from "./connections.functions";
const list = () => (listConnections as unknown as (a: { data: { program: string } }) => Promise<typeof row[]>)({ data: { program: "kkb" } });
beforeEach(() => { m.email = "someone@example.com"; m.admin = false; });
describe("listConnections", () => {
  it("gives non-admins on/off and status only", async () => {
    const [r] = await list();
    expect(r).toMatchObject({ id: "c1", enabled: true, status: "error", sheet_id: "", tab_name: null, last_error: null });
  });
  it("gives admins and legacy logins the full row", async () => {
    m.admin = true;
    expect((await list())[0]).toEqual(row);
    m.admin = false; m.email = "legacy@example.com";
    expect((await list())[0]).toEqual(row);
  });
});
