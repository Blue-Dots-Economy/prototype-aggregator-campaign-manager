import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cronRequestRejection, matchesCronSecret, snapshotSecretRejection, type CronKeyLoader } from "./cron-secret.server";
afterEach(() => vi.unstubAllEnvs());
const none: CronKeyLoader = async () => null;
const db = (value: string): CronKeyLoader => async () => value;
const req = (headers: Record<string, string> = {}) => new Request("https://example.invalid", { method: "POST", headers });

it("snapshot cron fails closed when neither source has a secret", async () => {
  vi.stubEnv("SYNC_CRON_SECRET", "");
  expect((await snapshotSecretRejection(req(), none))?.status).toBe(503);
});
it("snapshot cron rejects missing, same-length incorrect, and shorter env secrets", async () => {
  vi.stubEnv("SYNC_CRON_SECRET", "expected");
  for (const actual of ["", "expectee", "short"]) expect((await snapshotSecretRejection(req({ "x-sync-secret": actual }), none))?.status).toBe(401);
  expect(await snapshotSecretRejection(req({ "x-sync-secret": "expected" }), none)).toBeNull();
});
describe("database-held scheduler key", () => {
  it("accepts the matching key and rejects a mismatch with 401", async () => {
    vi.stubEnv("RAYA_SYNC_SECRET", "");
    expect(await cronRequestRejection(req({ "x-sync-secret": "db-key" }), "raya_sync", db("db-key"))).toBeNull();
    expect((await cronRequestRejection(req({ "x-sync-secret": "db-kez" }), "raya_sync", db("db-key")))?.status).toBe(401);
    expect((await cronRequestRejection(req(), "raya_sync", db("db-key")))?.status).toBe(401);
  });
  it("uses each route's header format", async () => {
    vi.stubEnv("AUTOPILOT_SECRET", ""); vi.stubEnv("BOT_DOCTOR_SECRET", "");
    expect(await cronRequestRejection(req({ authorization: "Bearer k" }), "autopilot", db("k"))).toBeNull();
    expect((await cronRequestRejection(req({ authorization: "k" }), "autopilot", db("k")))?.status).toBe(401);
    expect(await cronRequestRejection(req({ "x-cron-secret": "k" }), "bot_doctor", db("k"))).toBeNull();
  });
  it("still accepts the legacy env secret alongside the database key", async () => {
    vi.stubEnv("BOT_DOCTOR_SECRET", "legacy");
    expect(await cronRequestRejection(req({ "x-cron-secret": "legacy" }), "bot_doctor", db("db-key"))).toBeNull();
    expect(await cronRequestRejection(req({ "x-cron-secret": "db-key" }), "bot_doctor", db("db-key"))).toBeNull();
  });
  it("returns 503 when the key cannot be loaded and no env secret is set", async () => {
    vi.stubEnv("AUTOPILOT_SECRET", "");
    expect((await cronRequestRejection(req({ authorization: "Bearer x" }), "autopilot", none))?.status).toBe(503);
  });
});
it("compares UTF-8 bytes and lengths", () => {
  expect(matchesCronSecret("abcd", "abce")).toBe(false);
  expect(matchesCronSecret("a", "abcd")).toBe(false);
  expect(matchesCronSecret(null, "secret")).toBe(false);
  expect(matchesCronSecret("secret", "secret")).toBe(true);
});

const connected = !!process.env["SUPABASE_DB_URL"];
describe.runIf(connected)("key lookup privileges", () => {
  const q = (sql: string) => {
    const c = new URL(process.env["SUPABASE_DB_URL"] ?? "");
    return execFileSync("psql", ["-X", "-At", "-c", sql], { encoding: "utf8", env: { ...process.env, PGHOST: c.hostname, PGPORT: c.port || "5432", PGDATABASE: c.pathname.slice(1), PGUSER: decodeURIComponent(c.username), PGPASSWORD: decodeURIComponent(c.password) } }).trim();
  };
  it("is executable by service_role only, and the key table is unreadable by visitors", () => {
    const fn = "public.get_cron_secret(text)";
    expect(q(`select has_function_privilege('anon','${fn}','execute')::text||has_function_privilege('authenticated','${fn}','execute')::text||has_function_privilege('service_role','${fn}','execute')::text`)).toBe("falsefalsetrue");
    expect(q("select has_table_privilege('anon','public.cron_hook_keys','select')::text||has_table_privilege('authenticated','public.cron_hook_keys','select')::text")).toBe("falsefalse");
  });
});
