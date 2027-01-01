import { createServerFn } from "@tanstack/react-start";
import { ROLE_ROUTES, TEMP_PASSWORD } from "@/auth/permissions";

async function sb() {
  const { sbForAuth } = await import("./db.server");
  return sbForAuth();
}

export interface AppUser {
  email: string; name: string | null; role: string;
  district: string | null; program: string | null;
  node_type: string | null; node_name: string | null;
  active: boolean; created_at: string;
  /** Legacy or ecosystem login: shown, never changed from this screen. */
  locked?: boolean;
}

const LOCKED_MESSAGE = "Legacy and ecosystem logins can't be changed here.";
/** Legacy logins and ecosystem logins are hands off (Gaurav): refuse to change one or to make one. */
export function assertEditableLogin(isLegacy: (email: string) => boolean, email: string, existingRole: string | null, newRole: string | null): void {
  if (isLegacy(email.trim().toLowerCase()) || existingRole === "ecosystem" || newRole === "ecosystem") throw new Error(LOCKED_MESSAGE);
}

export const listAppUsers = createServerFn({ method: "GET" }).handler(async (): Promise<AppUser[]> => {
  const { requireAdmin, isLegacyEmail } = await import("./write-auth.server");
  await requireAdmin();
  const { data, error } = await (await sb()).from("app_users")
    .select("email,name,role,district,program,node_type,node_name,active,created_at")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return ((data ?? []) as AppUser[]).map((u) => ({ ...u, locked: isLegacyEmail(u.email.trim().toLowerCase()) || u.role === "ecosystem" }));
});

export interface UpsertAppUserInput {
  email: string; name?: string; role: string;
  district?: string; program?: string; node_type?: string; node_name?: string;
  password?: string; active?: boolean;
}

export function assertPasswordRule(isNewUser: boolean, password?: string): void {
  if (!isNewUser && !password) return;
  if ((password?.length ?? 0) < 8) {
    throw new Error("Set a password of at least 8 characters for a new user.");
  }
  // bcrypt reads only the first 72 bytes, so anything longer would be cut without a word.
  if (new TextEncoder().encode(password ?? "").length > 72) throw new Error("The password is too long. Use at most 72 characters.");
}

/** A Samadhan password an admin sets is temporary (the person sets their own at sign-in); other edits keep that mark. */
export function nodeTypeFor(role: string, password: string | undefined, requested: string, existing: string | null): string {
  if (role !== "samadhan") return requested;
  if (password || existing === TEMP_PASSWORD) return TEMP_PASSWORD;
  return requested;
}

/** Blocks changes that would lock admins out: self-demotion/deactivation, or zero active admins left. */
export function assertAdminChangeAllowed(
  callerEmail: string,
  users: Pick<AppUser, "email" | "role" | "active">[],
  target: { email: string; role?: string; active: boolean },
): void {
  // Compare case-insensitively: stored emails keep their case, the session email is lowercased.
  const same = (a: string) => a.trim().toLowerCase() === target.email.trim().toLowerCase();
  const stillAdmin = target.active && (target.role ?? users.find((u) => same(u.email))?.role) === "admin";
  if (stillAdmin) return;
  if (same(callerEmail)) throw new Error("You cannot remove your own admin access or deactivate yourself.");
  const remaining = users.filter((u) => !same(u.email) && u.role === "admin" && u.active).length;
  if (remaining === 0) throw new Error("This would leave no active admin. Make someone else admin first.");
}

async function loadAdminGuardUsers() {
  // Only admins matter to the guard; filtering also keeps them under PostgREST's 1,000-row cap.
  const { data, error } = await (await sb()).from("app_users").select("email,role,active").eq("role", "admin");
  if (error) throw new Error(error.message);
  return (data ?? []) as Pick<AppUser, "email" | "role" | "active">[];
}

export const upsertAppUser = createServerFn({ method: "POST" })
  .inputValidator((d: { user: UpsertAppUserInput }) => d)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { requireAdmin, isLegacyEmail } = await import("./write-auth.server");
    const caller = await requireAdmin();
    // Trim only: app_users.email is case-sensitive, so lowercasing would duplicate an existing mixed-case row.
    const u = { ...data.user, email: data.user.email?.trim() };
    if (!u.email || !u.role) throw new Error("Email and role are required.");
    if (!Object.hasOwn(ROLE_ROUTES, u.role)) throw new Error("Unknown role.");
    const { data: existingUser, error: existingUserError } = await (await sb()).from("app_users")
      .select("email,node_type,role")
      .eq("email", u.email) // same key upsert_app_user writes
      .maybeSingle();
    if (existingUserError) throw new Error(existingUserError.message);
    assertEditableLogin(isLegacyEmail, u.email, existingUser?.role ?? null, u.role);
    assertPasswordRule(!existingUser, u.password);
    assertAdminChangeAllowed(caller, await loadAdminGuardUsers(), { email: u.email, role: u.role, active: u.active ?? true });
    const { error } = await (await sb()).rpc("upsert_app_user", {
      _email: u.email, _name: u.name ?? "", _role: u.role,
      _district: u.district ?? "", _program: u.program ?? "",
      _node_type: nodeTypeFor(u.role, u.password, u.node_type ?? "", existingUser?.node_type ?? null), _node_name: u.node_name ?? "",
      _password: u.password ?? null, _active: u.active ?? true,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setAppUserActive = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; active: boolean }) => d)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { requireAdmin, isLegacyEmail } = await import("./write-auth.server");
    const caller = await requireAdmin();
    const { data: target, error: targetError } = await (await sb()).from("app_users")
      .select("role").eq("email", data.email.trim()).maybeSingle();
    if (targetError) throw new Error(targetError.message);
    assertEditableLogin(isLegacyEmail, data.email, target?.role ?? null, null);
    if (!data.active) assertAdminChangeAllowed(caller, await loadAdminGuardUsers(), { email: data.email, active: false });
    const { data: changed, error } = await (await sb()).from("app_users")
      .update({ active: data.active, updated_at: new Date().toISOString() })
      .eq("email", data.email.trim()) // case-sensitive key, as in upsertAppUser
      .select("email");
    if (error) throw new Error(error.message);
    if (!changed?.length) throw new Error("No user with that email was found.");
    return { ok: true };
  });
