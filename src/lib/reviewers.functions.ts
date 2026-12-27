import { createServerFn } from "@tanstack/react-start";

// Auth + reviewer tables live wherever auth lives. Use the flag-based selector so that
// today (cutover off) everything runs on the CURRENT project exactly as before, and at
// cutover (ROZGAR_CUTOVER on) all of these move to the new project in lockstep with login.
async function sb() {
  const { sbForAuth } = await import("@/lib/db.server");
  return sbForAuth();
}
const ADMIN_CREDENTIALS: Record<string, string> = {
  "admin@bluedots.com": "456789",
  "sanketika@bluedots.com": "456789",
  "aggregator-coordinator@bluedots.com": "456789",
  "aggregator-owner@bluedots.com": "456789",
};
const ECOSYSTEM_CREDENTIALS: Record<string, string> = {
  "ecosystem@bluedots.com": "456789",
};

/** True when the registry row for this email exists and has no password hash. Emails are matched
 *  case-insensitively, like app_user_login. A failed lookup counts as "no password" so login fails closed. */
export async function hasNoPassword(
  client: { from: (t: string) => any },
  email: string,
): Promise<boolean> {
  const pattern = email.replace(/[\\%_]/g, (c) => "\\" + c);
  const { data, error } = await client.from("app_users").select("password_hash").ilike("email", pattern).limit(1);
  if (error) return true;
  const row = (data ?? [])[0] as { password_hash?: string | null } | undefined;
  return !!row && !row.password_hash;
}

export const resolveLogin = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; password?: string }) => d)
  .handler(async ({ data }): Promise<{ role: "admin" | "user" | "ecosystem" | "jfc" | "jfc_readonly" | "hhh" | "samadhan" | "owner" | "coordinator" | "voicera" | null; name?: string | null; district?: string | null; program?: string | null; node_type?: string | null; node_name?: string | null }> => {
    const email = (data.email || "").trim().toLowerCase();
    const password = data.password || "";
    const client = await sb();
    try {
      // An active registry account with no password must not sign in on email alone (Gaurav, 2026-12-27).
      // It can still sign in when its built-in legacy password matches; otherwise it waits for an admin to set one.
      const legacyMatch = (ADMIN_CREDENTIALS[email] ?? ECOSYSTEM_CREDENTIALS[email]) === password && password !== "";
      if (!legacyMatch && (await hasNoPassword(client, email))) return { role: null };
      const { data: rows } = await client.rpc("app_user_login", { _email: email, _password: password || null });
      const row = (Array.isArray(rows) ? rows[0] : rows) as Record<string, string> | undefined;
      if (row?.role) {
        // Separate signed, httpOnly credential for server-only Blue Dots mirrors.
        const { issueBlueDotsSession } = await import("./blue-dots-auth.server");
        await issueBlueDotsSession(email);
        return {
          role: row.role as "admin" | "user" | "ecosystem" | "jfc" | "jfc_readonly" | "hhh" | "samadhan" | "owner" | "coordinator" | "voicera",
          name: row.name ?? null,
          district: row.district ?? null,
          program: row.program ?? null,
          node_type: row.node_type ?? null,
          node_name: row.node_name ?? null,
        };
      }
    } catch { /* fall through to legacy checks */ }
    if (ADMIN_CREDENTIALS[email] && ADMIN_CREDENTIALS[email] === password) {
      const { issueBlueDotsSession } = await import("./blue-dots-auth.server");
      await issueBlueDotsSession(email);
      return { role: "admin" };
    }
    if (ECOSYSTEM_CREDENTIALS[email] && ECOSYSTEM_CREDENTIALS[email] === password) {
      const { issueBlueDotsSession } = await import("./blue-dots-auth.server");
      await issueBlueDotsSession(email);
      return { role: "ecosystem" };
    }
    return { role: null };
  });
