import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));

const rpc = vi.hoisted(() => vi.fn(async () => ({ error: null })));
const guardUsers = vi.hoisted(() => ({ list: [{ email: "me@x.org", role: "admin", active: true }] }));
const update = vi.hoisted(() => vi.fn(() => ({ eq: async () => ({ error: null }) })));
vi.mock("./write-auth.server", () => ({ requireAdmin: async () => "me@x.org" }));
vi.mock("@/lib/db.server", () => ({ sbForAuth: () => ({
  rpc, from: () => ({ update, select: () => Object.assign(Promise.resolve({ data: guardUsers.list, error: null }), {
    // eq("role", "admin") is awaited by the guard read; eq("email", …).maybeSingle() by the existing-user check.
    eq: () => Object.assign(Promise.resolve({ data: guardUsers.list, error: null }), { maybeSingle: async () => ({ data: null, error: null }) }),
  }) }),
}) }));

import { assertAdminChangeAllowed, assertPasswordRule, setAppUserActive, upsertAppUser } from "./app-users.functions";

const users = [
  { email: "me@x.org", role: "admin", active: true },
  { email: "other@x.org", role: "admin", active: true },
  { email: "user@x.org", role: "user", active: true },
];

describe("assertAdminChangeAllowed", () => {
  it("blocks deactivating yourself", () => {
    expect(() => assertAdminChangeAllowed("me@x.org", users, { email: "ME@x.org", active: false })).toThrow(/yourself/);
  });
  it("blocks changing your own role away from admin", () => {
    expect(() => assertAdminChangeAllowed("me@x.org", users, { email: "me@x.org", role: "user", active: true })).toThrow(/own admin/);
  });
  it("allows editing yourself while staying an active admin", () => {
    expect(() => assertAdminChangeAllowed("me@x.org", users, { email: "me@x.org", role: "admin", active: true })).not.toThrow();
  });
  it("blocks a change that leaves zero active admins", () => {
    expect(() => assertAdminChangeAllowed("me@x.org", [{ email: "a@x.org", role: "admin", active: true }], { email: "a@x.org", active: false })).toThrow(/no active admin/);
    expect(() => assertAdminChangeAllowed("me@x.org", [{ email: "a@x.org", role: "admin", active: true }], { email: "a@x.org", role: "user", active: true })).toThrow(/no active admin/);
  });
  it("matches stored mixed-case emails when counting admins", () => {
    expect(() => assertAdminChangeAllowed("me@x.org", [{ email: "Last@X.org", role: "admin", active: true }], { email: "Last@X.org", active: false })).toThrow(/no active admin/);
    expect(() => assertAdminChangeAllowed("me@x.org", [{ email: "Me@X.org", role: "admin", active: true }, ...users.slice(1)], { email: "Me@X.org", active: false })).toThrow(/yourself/);
  });
  it("allows deactivating another admin when one remains, and normal users", () => {
    expect(() => assertAdminChangeAllowed("me@x.org", users, { email: "other@x.org", active: false })).not.toThrow();
    expect(() => assertAdminChangeAllowed("me@x.org", users, { email: "user@x.org", active: false })).not.toThrow();
  });
});

describe("assertPasswordRule", () => {
  it("requires a password for a new user", () => {
    expect(() => assertPasswordRule(true)).toThrow("Set a password of at least 8 characters for a new user.");
    expect(() => assertPasswordRule(true, "")).toThrow("Set a password of at least 8 characters for a new user.");
  });

  it("rejects a new-user password under 8 characters", () => {
    expect(() => assertPasswordRule(true, "1234567")).toThrow("Set a password of at least 8 characters for a new user.");
  });

  it("allows a new-user password with at least 8 characters", () => {
    expect(() => assertPasswordRule(true, "12345678")).not.toThrow();
  });

  it("allows editing an existing user without a password", () => {
    expect(() => assertPasswordRule(false)).not.toThrow();
    expect(() => assertPasswordRule(false, "")).not.toThrow();
  });

  it("rejects an existing-user password under 8 characters", () => {
    expect(() => assertPasswordRule(false, "1234567")).toThrow("Set a password of at least 8 characters for a new user.");
  });

  it("allows an existing-user password with at least 8 characters", () => {
    expect(() => assertPasswordRule(false, "12345678")).not.toThrow();
  });
});

describe("upsertAppUser", () => {
  it("rejects an unknown role", async () => {
    await expect(upsertAppUser({ data: { user: { email: "a@x.org", role: "superuser" } } } as never)).rejects.toThrow(/Unknown role/);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("trims the email but keeps its case", async () => {
    await upsertAppUser({ data: { user: { email: "  New@X.org ", role: "jfc", password: "12345678" } } } as never);
    expect(rpc).toHaveBeenCalledWith("upsert_app_user", expect.objectContaining({ _email: "New@X.org", _role: "jfc" }));
  });
});

describe("last active admin guard on the server paths", () => {
  it("refuses deactivating or demoting the last active admin, whatever the email case", async () => {
    guardUsers.list = [{ email: "me@x.org", role: "user", active: true }, { email: "Last@X.org", role: "admin", active: true }];
    rpc.mockClear();
    await expect(upsertAppUser({ data: { user: { email: "last@x.org", role: "admin", active: false, password: "12345678" } } } as never)).rejects.toThrow(/no active admin/);
    await expect(upsertAppUser({ data: { user: { email: "LAST@x.org", role: "jfc", active: true, password: "12345678" } } } as never)).rejects.toThrow(/no active admin/);
    await expect(setAppUserActive({ data: { email: "last@X.ORG", active: false } } as never)).rejects.toThrow(/no active admin/);
    expect(rpc).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    guardUsers.list = [{ email: "me@x.org", role: "admin", active: true }];
  });
});
