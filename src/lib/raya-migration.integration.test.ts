import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
const connected = !!process.env["SUPABASE_DB_URL"] && !!process.env["SUPABASE_SERVICE_ROLE_KEY"];
function query(sql: string): string {
  const connection = new URL(process.env["SUPABASE_DB_URL"] ?? "postgres://localhost/postgres");
  return execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8", env: {
    ...process.env, PGHOST: connection.hostname, PGPORT: connection.port || "5432", PGDATABASE: connection.pathname.slice(1),
    PGUSER: decodeURIComponent(connection.username), PGPASSWORD: decodeURIComponent(connection.password),
  } }).trim();
}
async function rpc(name: string, args: Record<string, unknown>) {
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
  const response = await fetch(`http://127.0.0.1:8001/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(args) });
  expect(response.status).toBe(200);
  return response.json();
}
describe.runIf(connected)("draft Raya migration behavior", () => {
  it("SQL strips all six private keys and keeps the location flag", async () => {
    expect(await rpc("raya_fields_of", { p_out: { jobs_shown: true, pincode: "560001", pin: "123456", mobile: "9876543210", number: "9876543210", whatsapp: "9876543210", email: "test@example.com" } })).toEqual({ jobs_shown: "Yes", loc_pin: "Yes" });
    expect(query("SELECT count(*) FROM public.raya_calls c WHERE EXISTS (SELECT 1 FROM jsonb_object_keys(c.fields) k WHERE k ~* 'pincode|^pin$|mobile|number|whatsapp|email')")).toBe("0");
  });
  it("has exactly one global running index, with no backfill exemption", () => {
    const indexes = query("SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='raya_sync_runs' AND indexname LIKE '%running%'").split("\n");
    expect(indexes).toHaveLength(1); expect(indexes[0]).toContain("UNIQUE INDEX raya_sync_runs_one_running_idx"); expect(indexes[0]).not.toContain("backfill");
  });
  it("SQL callback derivation uses IST and preserves false/unknown answers", async () => {
    expect(await rpc("raya_callback_at", { p_value: "2026-12-20 09:15" })).toBe("2026-12-20T03:45:00+00:00");
    expect(await rpc("raya_callback_asked", { p_value: "no." })).toBe(false);
    expect(await rpc("raya_callback_asked", { p_value: "maybe" })).toBeNull();
    const key = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
    const response = await fetch("http://127.0.0.1:8001/rest/v1/raya_call_details?select=call_id,outputs&limit=20", { headers: { apikey: key, authorization: `Bearer ${key}` } });
    expect(response.status).toBe(200);
    const details = await response.json() as Array<{ call_id: string; outputs: Record<string, unknown> | null }>;
    for (const detail of details) {
      const stored = await fetch(`http://127.0.0.1:8001/rest/v1/raya_calls?select=callback_at,callback_asked&call_id=eq.${encodeURIComponent(detail.call_id)}`, { headers: { apikey: key, authorization: `Bearer ${key}` } });
      const rows = await stored.json() as Array<{ callback_at: string | null; callback_asked: boolean | null }>;
      const row = rows[0];
      if (!row) continue;
      const raw = detail.outputs?.["callback_requested"] ?? null;
      const expectedAt = await rpc("raya_callback_at", { p_value: raw }) as string | null;
      const expectedAsked = await rpc("raya_callback_asked", { p_value: raw });
      expect(row.callback_at ? new Date(row.callback_at).toISOString() : null).toBe(expectedAt ? new Date(expectedAt).toISOString() : null);
      expect(row.callback_asked).toBe(expectedAsked);
    }
  });
});
