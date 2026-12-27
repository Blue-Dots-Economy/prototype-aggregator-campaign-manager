import { describe, expect, it } from "vitest";
import { hasNoPassword } from "./reviewers.functions";

function client(result: { data?: unknown[] | null; error?: unknown }, seen: string[] = []) {
  return {
    from: () => ({
      select: () => ({
        ilike: (_col: string, pattern: string) => {
          seen.push(pattern);
          return { limit: async () => ({ data: result.data ?? null, error: result.error ?? null }) };
        },
      }),
    }),
  };
}

describe("hasNoPassword", () => {
  it("is true for a registry row without a password hash", async () => {
    expect(await hasNoPassword(client({ data: [{ password_hash: null }] }), "a@x.org")).toBe(true);
  });
  it("is false when a password hash is set", async () => {
    expect(await hasNoPassword(client({ data: [{ password_hash: "$2a$hash" }] }), "a@x.org")).toBe(false);
  });
  it("is false when there is no registry row (legacy-only login)", async () => {
    expect(await hasNoPassword(client({ data: [] }), "a@x.org")).toBe(false);
  });
  it("fails closed when the lookup errors", async () => {
    expect(await hasNoPassword(client({ error: { message: "boom" } }), "a@x.org")).toBe(true);
  });
  it("escapes LIKE wildcards so parth_b cannot match parthxb", async () => {
    const seen: string[] = [];
    await hasNoPassword(client({ data: [] }, seen), "parth_b%@x.org");
    expect(seen[0]).toBe("parth\\_b\\%@x.org");
  });
});
