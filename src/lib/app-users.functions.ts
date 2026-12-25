import { createServerFn } from "@tanstack/react-start";

async function sb() {
  const { sbForAuth } = await import("./db.server");
  return sbForAuth();
}

export interface AppUser {
  email: string; name: string | null; role: string;
  district: string | null; program: string | null;
  node_type: string | null; node_name: string | null;
  active: boolean; created_at: string;
}

export const listAppUsers = createServerFn({ method: "GET" }).handler(async (): Promise<AppUser[]> => {
  const { requireAdmin } = await import("./write-auth.server");
  await requireAdmin();
  const { data, error } = await (await sb()).from("app_users")
    .select("email,name,role,district,program,node_type,node_name,active,created_at")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as AppUser[];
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
}

/** Blocks changes that would lock admins out: self-demotion/deactivation, or zero active admins left. */
export function assertAdminChangeAllowed(
  callerEmail: string,
  users: Pick<AppUser, "email" | "role" | "active">[],
  target: { email: string; role?: string; active: boolean },
): void {
  const email = target.email.trim().toLowerCase();
  const stillAdmin = target.active && (target.role ?? users.find((u) => u.email === email)?.role) === "admin";
  if (stillAdmin) return;
  if (email === callerEmail.trim().toLowerCase()) throw new Error("You cannot remove your own admin access or deactivate yourself.");
  const remaining = users.filter((u) => u.email !== email && u.role === "admin" && u.active).length;
  if (remaining === 0) throw new Error("This would leave no active admin. Make someone else admin first.");
}

async function loadAdminGuardUsers() {
  const { data, error } = await (await sb()).from("app_users").select("email,role,active");
  if (error) throw new Error(error.message);
  return (data ?? []) as Pick<AppUser, "email" | "role" | "active">[];
}

export const upsertAppUser = createServerFn({ method: "POST" })
  .inputValidator((d: { user: UpsertAppUserInput }) => d)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { requireAdmin } = await import("./write-auth.server");
    const caller = await requireAdmin();
    const u = data.user;
    if (!u.email || !u.role) throw new Error("Email and role are required.");
    const { data: existingUser, error: existingUserError } = await (await sb()).from("app_users")
      .select("email")
      .eq("email", u.email.trim().toLowerCase())
      .maybeSingle();
    if (existingUserError) throw new Error(existingUserError.message);
    assertPasswordRule(!existingUser, u.password);
    assertAdminChangeAllowed(caller, await loadAdminGuardUsers(), { email: u.email, role: u.role, active: u.active ?? true });
    const { error } = await (await sb()).rpc("upsert_app_user", {
      _email: u.email, _name: u.name ?? "", _role: u.role,
      _district: u.district ?? "", _program: u.program ?? "",
      _node_type: u.node_type ?? "", _node_name: u.node_name ?? "",
      _password: u.password ?? null, _active: u.active ?? true,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setAppUserActive = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; active: boolean }) => d)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { requireAdmin } = await import("./write-auth.server");
    const caller = await requireAdmin();
    if (!data.active) assertAdminChangeAllowed(caller, await loadAdminGuardUsers(), { email: data.email, active: false });
    const { error } = await (await sb()).from("app_users")
      .update({ active: data.active, updated_at: new Date().toISOString() })
      .eq("email", data.email.trim().toLowerCase());
    if (error) throw new Error(error.message);
    return { ok: true };
  });
