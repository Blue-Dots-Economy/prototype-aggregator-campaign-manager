import { createServerFn } from "@tanstack/react-start";
import type { DistrictPayload } from "./district-dashboard.server";
import type { Login } from "./district-dashboard.model";
export type { DistrictPayload } from "./district-dashboard.server";

const LOGIN_OF: Record<string, Login> = { admin: "ekstep", hhh: "hhh", samadhan: "samadhan" };

/** District dashboard data. The signed login decides the scope (EkStep = admin, HHH, Samadhan); other roles are refused. */
export const fetchDistrictDashboard = createServerFn({ method: "POST" }).handler(async (): Promise<DistrictPayload> => {
  const { requireSessionRead } = await import("./write-auth.server");
  const email = await requireSessionRead();
  const { sbForAuth } = await import("./db.server");
  const { data: actor, error } = await sbForAuth().from("app_users").select("role,active").eq("email", email).maybeSingle();
  const login = !error && actor?.active === true ? LOGIN_OF[actor.role as string] : undefined;
  if (!login) throw new Error("Unauthorized");
  const { loadDistrictDashboard } = await import("./district-dashboard.server");
  return loadDistrictDashboard(login);
});
