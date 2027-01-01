import { createServerFn } from "@tanstack/react-start";
import { ATLAS_PILOT_EMAILS, RESULTS_PILOT_EMAILS, TEMP_PASSWORD } from "@/auth/permissions";

// Users page of the Samadhan login. Role and district are always set here, never taken from the browser.
export interface SamadhanUser { email: string; name: string | null; active: boolean; hasPassword: boolean; /** Someone else chose the password and they have not set their own yet. */ temporary: boolean }

async function manager() {
  const { requireSamadhanManager } = await import("./write-auth.server");
  const caller = await requireSamadhanManager();
  const { sbForAuth } = await import("./db.server");
  return { caller, db: sbForAuth() };
}
const cleanEmail = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
// bcrypt reads only the first 72 bytes, so anything longer would be cut without a word.
function assertPassword(v: unknown): asserts v is string {
  if (typeof v !== "string" || v.length < 8) throw new Error("The password needs at least 8 characters.");
  if (new TextEncoder().encode(v).length > 72) throw new Error("The password is too long. Use at most 72 characters.");
}

export const listSamadhanUsers = createServerFn({ method: "GET" }).handler(async (): Promise<SamadhanUser[]> => {
  const { db } = await manager();
  const { data, error } = await db.from("app_users").select("email,name,active,password_hash,node_type").eq("role", "samadhan").order("email");
  if (error) throw new Error("Could not load users.");
  return (data ?? []).map((u) => ({ email: u.email, name: u.name, active: u.active, hasPassword: !!u.password_hash, temporary: u.node_type === TEMP_PASSWORD }));
});

export const addSamadhanUser = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; name?: string; password: string }) => d)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { caller, db } = await manager();
    const email = cleanEmail(data.email), name = typeof data.name === "string" ? data.name.trim().slice(0, 100) : "";
    if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
    assertPassword(data.password);
    // Some emails open more than their role does, and reviewers sign in without a row here: a password set by Samadhan must not take one over.
    const { isLegacyEmail } = await import("./write-auth.server");
    const { SWITCH_EMAILS } = await import("./db.server");
    const [row, reviewer] = await Promise.all([
      db.from("app_users").select("email").eq("email", email).maybeSingle(),
      db.from("reviewers").select("email").eq("email", email).maybeSingle(),
    ]);
    if (row.error || reviewer.error) throw new Error("Could not check this email. Try again.");
    if (row.data || reviewer.data || isLegacyEmail(email) || ATLAS_PILOT_EMAILS.has(email) || RESULTS_PILOT_EMAILS.has(email) || SWITCH_EMAILS.has(email)) {
      throw new Error("This email cannot be added: it already has a login. Ask a Blue Dots admin.");
    }
    const { error } = await db.rpc("upsert_app_user", {
      _email: email, _name: name, _role: "samadhan", _district: caller.district ?? "",
      _program: "", _node_type: TEMP_PASSWORD, _node_name: "", _password: data.password, _active: true,
    });
    if (error) throw new Error("Could not add the user. Try again.");
    console.info("[samadhan-users] added", { by: caller.email, email });
    return { ok: true };
  });

export const resetSamadhanPassword = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; password: string }) => d)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { caller, db } = await manager();
    const email = cleanEmail(data.email);
    assertPassword(data.password);
    const { data: u, error: readError } = await db.from("app_users")
      .select("name,role,district,program,node_name,active").eq("email", email).maybeSingle();
    if (readError) throw new Error("Could not check this user. Try again.");
    if (!u || u.role !== "samadhan") throw new Error("You can only reset passwords of Samadhan users.");
    // The function writes every column, so all but the password and its mark go back as they are.
    const { error } = await db.rpc("upsert_app_user", {
      _email: email, _name: u.name ?? "", _role: "samadhan", _district: u.district ?? "", _program: u.program ?? "",
      _node_type: TEMP_PASSWORD, _node_name: u.node_name ?? "", _password: data.password, _active: u.active,
    });
    if (error) throw new Error("Could not reset the password. Try again.");
    console.info("[samadhan-users] password reset", { by: caller.email, email });
    return { ok: true };
  });

/** First sign-in with a password someone else chose: proves that password, saves the person's own, then signs them in.
 *  CREATE_PASSWORD_EMAILS logins without a password have none to prove: the first person to sign in creates it.
 *  Public like resolveLogin: there is no session before this. */
export const setFirstPassword = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; password: string; newPassword: string }) => d)
  .handler(async ({ data }) => {
    const email = cleanEmail(data.email), password = typeof data.password === "string" ? data.password : "";
    const { sbForAuth } = await import("./db.server");
    const db = sbForAuth();
    const { data: rows, error } = await db.rpc("app_user_login", { _email: email, _password: password || null });
    if (error) throw new Error("Could not save your password. Try again.");
    const u = (Array.isArray(rows) ? rows[0] : rows) as Record<string, string | null> | undefined;
    if (u?.role !== "samadhan") return { role: null };
    let creating = false;
    const { CREATE_PASSWORD_EMAILS } = await import("./write-auth.server");
    if (CREATE_PASSWORD_EMAILS.has(email)) {
      const { data: row, error: readError } = await db.from("app_users").select("password_hash").eq("email", email).maybeSingle();
      if (readError || !row) throw new Error("Could not save your password. Try again.");
      creating = !row.password_hash;
    }
    if (!creating && (!password || u.node_type !== TEMP_PASSWORD)) return { role: null };
    assertPassword(data.newPassword);
    if (!creating && data.newPassword === password) throw new Error("Choose a password different from the one you were given.");
    const { error: saveError } = await db.rpc("upsert_app_user", {
      _email: email, _name: u.name ?? "", _role: "samadhan", _district: u.district ?? "", _program: u.program ?? "",
      _node_type: "", _node_name: u.node_name ?? "", _password: data.newPassword, _active: true,
    });
    if (saveError) throw new Error("Could not save your password. Try again.");
    const { issueBlueDotsSession } = await import("./blue-dots-auth.server");
    await issueBlueDotsSession(email);
    return { role: "samadhan" as const, name: u.name, district: u.district, program: u.program, node_type: null, node_name: u.node_name };
  });
