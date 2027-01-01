import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));

const rpc = vi.hoisted(() => vi.fn(async () => ({ error: null })));
const guardUsers = vi.hoisted(() => ({ list: [{ email: "me@x.org", role: "admin", active: true }] }));
const update = vi.hoisted(() => vi.fn(() => ({ eq: () => ({ select: async () => ({ data: [{ email: "x" }], error: null }) }) })));
vi.mock("./write-auth.server", () => ({ requireAdmin: async () => "me@x.org", isLegacyEmail: (e: string) => e === "legacy@x.org" }));
vi.mock("@/lib/db.server", () => ({ sbForAuth: () => ({
  rpc, from: () => ({ update, select: () => Object.assign(Promise.resolve({ data: guardUsers.list, error: null }), {
    // eq("role", "admin") is awaited by the guard read; eq("email", …).maybeSingle() by the existing-user check.
    eq: () => Object.assign(Promise.resolve({ data: guardUsers.list, error: null }), { maybeSingle: async () => ({ data: null, error: null }) }),
  }) }),
}) }));

import { assertAdminChangeAllowed, assertEditableLogin, assertPasswordRule, nodeTypeFor, setAppUserActive, upsertAppUser } from "./app-users.functions";
import { TEMP_PASSWORD } from "@/auth/permissions";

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

describe("password length and reset flag", () => {
  it("rejects a password bcrypt would cut (over 72 bytes)", () => {
    expect(() => assertPasswordRule(true, "a".repeat(73))).toThrow(/too long/);
    expect(() => assertPasswordRule(true, "a".repeat(72))).not.toThrow();
  });
  it("marks a Samadhan password set by an admin as temporary, and keeps the mark on other edits", () => {
    expect(nodeTypeFor("samadhan", "newpass123", "", null)).toBe(TEMP_PASSWORD);
    expect(nodeTypeFor("samadhan", undefined, "", TEMP_PASSWORD)).toBe(TEMP_PASSWORD);
    expect(nodeTypeFor("samadhan", undefined, "", "")).toBe("");
    expect(nodeTypeFor("admin", "newpass123", "ecosystem", null)).toBe("ecosystem");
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

describe("setAppUserActive", () => {
  it("says so when no row matched the email", async () => {
    update.mockReturnValueOnce({ eq: () => ({ select: async () => ({ data: [], error: null }) }) });
    const run = setAppUserActive as unknown as (a: { data: { email: string; active: boolean } }) => Promise<unknown>;
    await expect(run({ data: { email: "nobody@x.org", active: true } })).rejects.toThrow(/No user/);
  });
});

describe("legacy and ecosystem logins", () => {
  const legacy = (e: string) => e === "legacy@x.org";
  it("refuses to change a legacy or ecosystem login, or make one", () => {
    expect(() => assertEditableLogin(legacy, "Legacy@X.org", "admin", "admin")).toThrow(/can't be changed here/);
    expect(() => assertEditableLogin(legacy, "eco@x.org", "ecosystem", "ecosystem")).toThrow(/can't be changed here/);
    expect(() => assertEditableLogin(legacy, "new@x.org", null, "ecosystem")).toThrow(/can't be changed here/);
  });
  it("allows other logins", () => {
    expect(() => assertEditableLogin(legacy, "s@x.org", "samadhan", "samadhan")).not.toThrow();
    expect(() => assertEditableLogin(legacy, "new@x.org", null, "jfc")).not.toThrow();
  });
  it("blocks deactivating a legacy login on the server", async () => {
    const run = setAppUserActive as unknown as (a: { data: { email: string; active: boolean } }) => Promise<unknown>;
    await expect(run({ data: { email: "legacy@x.org", active: false } })).rejects.toThrow(/can't be changed here/);
  });
});
