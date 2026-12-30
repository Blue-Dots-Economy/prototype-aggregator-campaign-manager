import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("jose", () => ({
  importPKCS8: async () => ({}),
  SignJWT: class {
    setProtectedHeader() { return this; } setIssuer() { return this; }
    setSubject() { return this; } setAudience() { return this; }
    setIssuedAt() { return this; } setExpirationTime() { return this; }
    async sign() { return "test-only"; }
  },
}));
import { readSheet } from "./sheets.server";
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("sheet paging", () => {
  it("returns empty for a grid-limit 400 only after the initial page", async () => {
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", JSON.stringify({ client_email: "test@example.invalid", private_key: "test-only" }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("oauth2")) return Response.json({ access_token: "test-only", expires_in: 3600 });
      if (url.includes("batchGet")) return new Response("Range exceeds grid limits", { status: 400 });
      return Response.json({ values: [["call_id"]] });
    }));
    await expect(readSheet("test-sheet", "Calls", 10002, 10000)).resolves.toMatchObject({ rows: [], effectiveTab: "Calls" });
    await expect(readSheet("test-sheet", "Calls", 2, 10000)).rejects.toThrow("Sheets read failed (400)");
  });
  it("does not hide other 400 errors after the first page", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("batchGet")
      ? new Response("Permission invalid", { status: 400 }) : Response.json({ values: [["call_id"]] })));
    await expect(readSheet("test-sheet", "Calls", 10002, 10000)).rejects.toThrow("Permission invalid");
  });
});
