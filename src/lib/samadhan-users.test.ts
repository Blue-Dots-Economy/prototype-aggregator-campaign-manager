import { beforeEach, describe, expect, it, vi } from "vitest";
import { canAccess } from "@/auth/permissions";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => { const b = { inputValidator: () => b, handler: (fn: unknown) => fn }; return b; },
}));
type Row = Record<string, unknown>;
const m = vi.hoisted(() => ({ session: "boss@samadhan.org", users: [] as Record<string, unknown>[], reviewers: [] as Record<string, unknown>[], rpc: vi.fn(async (..._a: unknown[]): Promise<{ data?: unknown; error: unknown }> => ({ error: null })) }));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: () => (m.session ? "token" : undefined), getRequest: () => null }));
vi.mock("jose", () => ({ createRemoteJWKSet: () => ({}), jwtVerify: async () => ({ payload: { email: m.session } }) }));
vi.mock("./db.server", () => ({
  SWITCH_EMAILS: new Set(["switch@bluedots.com"]), rememberVerifiedEmail: () => {},
  sbForAuth: () => ({ rpc: m.rpc, from: (t: "app_users" | "reviewers") => ({ select: () => ({ eq: (k: string, v: unknown) => {
    const rows = (t === "app_users" ? m.users : m.reviewers).filter((r) => r[k] === v);
    return { maybeSingle: async () => ({ data: rows[0] ?? null, error: null }), order: async () => ({ data: rows, error: null }) };
  } }) }) }),
}));
const issue = vi.hoisted(() => vi.fn());
vi.mock("./blue-dots-auth.server", () => ({ issueBlueDotsSession: issue }));
import * as fns from "./samadhan-users.functions";
const list = fns.listSamadhanUsers as unknown as () => Promise<Row[]>;
const add = (data: Row) => (fns.addSamadhanUser as unknown as (a: { data: Row }) => Promise<unknown>)({ data });
const reset = (data: Row) => (fns.resetSamadhanPassword as unknown as (a: { data: Row }) => Promise<unknown>)({ data });
const user = (email: string, role: string, more: Row = {}) => ({ email, role, name: null, active: true, district: "Ghaziabad", program: null, node_type: null, node_name: null, password_hash: "HASH", ...more });

beforeEach(() => {
  m.session = "boss@samadhan.org"; m.rpc.mockReset(); m.rpc.mockResolvedValue({ error: null });
  m.users = [user("boss@samadhan.org", "samadhan"), user("mate@samadhan.org", "samadhan", { name: "Mate", active: false, password_hash: null }), user("a@x.org", "admin"), user("h@x.org", "hhh")];
  m.reviewers = [{ email: "rev@x.org" }];
});
const PW = "longenough";

describe("who may manage Samadhan users", () => {
  const all = [() => list(), () => add({ email: "n@x.org", password: PW }), () => reset({ email: "mate@samadhan.org", password: PW })];
  it("refuses signed-out, other roles and switched-off logins", async () => {
    for (const s of ["", "h@x.org", "a@x.org", "rev@x.org"]) { m.session = s; for (const f of all) await expect(f(), s).rejects.toThrow("Unauthorized"); }
    m.session = "mate@samadhan.org"; for (const f of all) await expect(f()).rejects.toThrow("Unauthorized");
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("refuses a login that opens without a password", async () => {
    m.users[0].password_hash = null;
    for (const f of all) await expect(f()).rejects.toThrow(/no password yet/);
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("refuses a login whose own password was reset until it signs in again", async () => {
    m.users[0].node_type = "Temporary password";
    for (const f of all) await expect(f()).rejects.toThrow(/was reset/);
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("only Samadhan opens the page", () => {
    expect(canAccess("samadhan", "/users")).toBe(true);
    for (const r of ["hhh", "jfc", "user", "owner", "coordinator"] as const) expect(canAccess(r, "/users"), r).toBe(false);
  });
});

it("lists Samadhan logins only and never the password hash", async () => {
  const rows = await list();
  expect(rows.map((r) => r.email)).toEqual(["boss@samadhan.org", "mate@samadhan.org"]);
  expect(rows[1].hasPassword).toBe(false);
  expect(JSON.stringify(rows)).not.toContain("HASH");
});

describe("adding", () => {
  it("always creates a Samadhan login in the caller's district, whatever the browser sends", async () => {
    await add({ email: " New@X.org ", name: " New ", password: PW, role: "admin", district: "KA", _role: "admin" });
    expect(m.rpc).toHaveBeenCalledWith("upsert_app_user", { _email: "new@x.org", _name: "New", _role: "samadhan", _district: "Ghaziabad", _program: "", _node_type: "Temporary password", _node_name: "", _password: PW, _active: true });
  });
  it("refuses emails that already have a login or open more than their role", async () => {
    for (const email of ["A@x.org", "mate@samadhan.org", "rev@x.org", "admin@bluedots.com", "aryan@bluedots.com", "gaurav.khandelwal@ekstepplus.org", "switch@bluedots.com"]) await expect(add({ email, password: PW }), email).rejects.toThrow(/already has a login/);
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("refuses bad emails and passwords", async () => {
    for (const email of ["", "nope", "a b@x.org", undefined]) await expect(add({ email, password: PW })).rejects.toThrow(/valid email/);
    for (const password of ["", "1234567", undefined, null]) await expect(add({ email: "n@x.org", password })).rejects.toThrow(/8 characters/);
    await expect(add({ email: "n@x.org", password: "é".repeat(40) })).rejects.toThrow(/too long/);
    expect(m.rpc).not.toHaveBeenCalled();
  });
});

describe("resetting", () => {
  it("changes only the password and marks it temporary", async () => {
    await reset({ email: "Mate@samadhan.org", password: PW });
    expect(m.rpc).toHaveBeenCalledWith("upsert_app_user", { _email: "mate@samadhan.org", _name: "Mate", _role: "samadhan", _district: "Ghaziabad", _program: "", _node_type: "Temporary password", _node_name: "", _password: PW, _active: false });
  });
  it("refuses other roles, unknown emails and short passwords", async () => {
    for (const email of ["a@x.org", "h@x.org", "rev@x.org", "ghost@x.org"]) await expect(reset({ email, password: PW }), email).rejects.toThrow(/only reset passwords of Samadhan/);
    await expect(reset({ email: "mate@samadhan.org", password: "short" })).rejects.toThrow(/8 characters/);
    expect(m.rpc).not.toHaveBeenCalled();
  });
});

describe("first sign-in", () => {
  const first = (data: Row) => (fns.setFirstPassword as unknown as (a: { data: Row }) => Promise<Row>)({ data });
  const row = { role: "samadhan", name: "New", district: "Ghaziabad", program: null, node_type: "Temporary password", node_name: null };
  const answer = (login: unknown, save: unknown = { error: null }) => m.rpc.mockImplementation(async (fn: unknown) => (fn === "app_user_login" ? { data: login ? [login] : [], error: null } : save) as never);
  const saved = () => m.rpc.mock.calls.filter((c) => c[0] === "upsert_app_user");
  beforeEach(() => { m.session = ""; issue.mockReset(); });

  it("saves the person's own password, clears the mark, then signs them in", async () => {
    answer(row);
    expect((await first({ email: " New@X.org", password: PW, newPassword: "my own one" })).role).toBe("samadhan");
    expect(m.rpc).toHaveBeenCalledWith("app_user_login", { _email: "new@x.org", _password: PW });
    expect(saved()).toEqual([["upsert_app_user", { _email: "new@x.org", _name: "New", _role: "samadhan", _district: "Ghaziabad", _program: "", _node_type: "", _node_name: "", _password: "my own one", _active: true }]]);
    expect(issue).toHaveBeenCalledWith("new@x.org");
  });
  it("does nothing for a wrong password, no password, another role, or a login that already has its own", async () => {
    for (const [r, password] of [[null, "wrong"], [row, ""], [{ ...row, role: "admin" }, PW], [{ ...row, node_type: null }, PW]] as const) {
      answer(r);
      expect(await first({ email: "new@x.org", password, newPassword: "my own one" })).toEqual({ role: null });
    }
    expect(saved()).toEqual([]);
    expect(issue).not.toHaveBeenCalled();
  });
  it("lets Ashish and Anurag create a password only while they have none", async () => {
    const email = "ashish@samadhan.group", own = { ...row, node_type: null };
    m.users = [user(email, "samadhan", { password_hash: null }), user("new@x.org", "samadhan", { password_hash: null })];
    answer(own);
    await expect(first({ email, password: "", newPassword: "short" })).rejects.toThrow(/8 characters/);
    expect((await first({ email: "Ashish@samadhan.group", password: "", newPassword: "my own one" })).role).toBe("samadhan");
    expect(saved()).toHaveLength(1);
    expect(saved()[0][1]).toMatchObject({ _email: email, _role: "samadhan", _node_type: "", _password: "my own one" });
    m.users[0].password_hash = "HASH";
    expect(await first({ email, password: "my own one", newPassword: "another one" })).toEqual({ role: null });
    expect(await first({ email: "new@x.org", password: "", newPassword: "my own one" })).toEqual({ role: null });
    expect(saved()).toHaveLength(1);
    expect(issue).toHaveBeenCalledTimes(1);
  });
  it("refuses a short password or the same one again, and gives no session if saving fails", async () => {
    answer(row);
    await expect(first({ email: "new@x.org", password: PW, newPassword: "short" })).rejects.toThrow(/8 characters/);
    await expect(first({ email: "new@x.org", password: PW, newPassword: PW })).rejects.toThrow(/different/);
    expect(saved()).toEqual([]);
    answer(row, { error: { message: "down" } });
    await expect(first({ email: "new@x.org", password: PW, newPassword: "my own one" })).rejects.toThrow(/Try again/);
    expect(issue).not.toHaveBeenCalled();
  });
});
