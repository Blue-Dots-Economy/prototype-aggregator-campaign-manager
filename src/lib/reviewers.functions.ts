import { createServerFn } from "@tanstack/react-start";
import { TEMP_PASSWORD } from "@/auth/permissions";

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

export const resolveLogin = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; password?: string }) => d)
  .handler(async ({ data }): Promise<{ role: "admin" | "user" | "ecosystem" | "jfc" | "jfc_readonly" | "hhh" | "samadhan" | "owner" | "coordinator" | "voicera" | null; name?: string | null; district?: string | null; program?: string | null; node_type?: string | null; node_name?: string | null; /** Right password, but someone else chose it: no session until setFirstPassword. */ mustSetPassword?: boolean; /** The login has no password yet: no session until the person creates one. */ mustCreatePassword?: boolean }> => {
    const email = (data.email || "").trim().toLowerCase();
    const password = data.password || "";
    const client = await sb();
    let outage: unknown = null;
    try {
      const { data: rows, error } = await client.rpc("app_user_login", { _email: email, _password: password || null });
      if (error) throw error;
      const row = (Array.isArray(rows) ? rows[0] : rows) as Record<string, string> | undefined;
      if (row?.role === "samadhan" && row.node_type === TEMP_PASSWORD) return { role: null, mustSetPassword: true };
      if (row?.role === "samadhan" && (await import("./write-auth.server")).CREATE_PASSWORD_EMAILS.has(email)) {
        const { data: u, error: readError } = await client.from("app_users").select("password_hash").eq("email", email).maybeSingle();
        if (readError || !u) throw readError ?? new Error("login not found");
        if (!u.password_hash) return { role: null, mustCreatePassword: true };
      }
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
    } catch (e) { outage = e; /* fall through to legacy checks */ }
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
    // The login check itself failed: do not report it as a wrong password.
    if (outage) {
      console.error("[login] sign-in check failed", outage);
      throw new Error("Sign-in is not available right now.");
    }
    return { role: null };
  });
