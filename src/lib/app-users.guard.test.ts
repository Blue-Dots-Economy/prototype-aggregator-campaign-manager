import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));

import { assertAdminChangeAllowed, assertPasswordRule } from "./app-users.functions";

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
