import { requireSessionRead } from "@/lib/write-auth.server";

const ALLOWED = new Set(["admin", "jfc", "jfc_readonly"]);

/** Bot Doctor is limited to its three roles even though it uses the shared signed session. */
export async function requireBotDoctorRead(): Promise<string> {
  const email = await requireSessionRead();
  const { sbForAuth } = await import("@/lib/db.server");
  const { data: actor, error } = await sbForAuth()
    .from("app_users")
    .select("role,active")
    .eq("email", email)
    .maybeSingle();
  if (error || !actor || actor.active !== true || !ALLOWED.has(actor.role)) {
    throw new Error("Unauthorized");
  }
  return email;
}
