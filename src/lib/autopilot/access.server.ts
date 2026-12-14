import { requireSessionRead } from "@/lib/write-auth.server";

export async function requireAutopilotRead(): Promise<{ email: string; admin: boolean }> {
  const email = await requireSessionRead();
  const { sbForAuth } = await import("@/lib/db.server");
  const { data: actor, error } = await sbForAuth().from("app_users")
    .select("role,active").eq("email", email).maybeSingle();
  if (error || !actor || actor.active !== true) throw new Error("Unauthorized");
  return { email, admin: actor.role === "admin" };
}
