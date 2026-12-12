import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { jwtVerify } from "jose";
import { isBlueDotsV2Pilot } from "@/auth/permissions";
import type { Role } from "@/auth/context";

const ROLES = new Set<Role>(["admin", "user", "ecosystem", "jfc", "jfc_readonly", "owner", "coordinator", "voicera"]);

/** Restores only a signed-in, active pilot account. Identity comes from the signed cookie, never client input. */
export const fetchPilotSession = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const token = getCookie("bd_session");
    const secret = process.env["BD_SESSION_SECRET"];
    if (!token || !secret) return null;

    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!isBlueDotsV2Pilot(email)) return null;

    const { sbForAuth } = await import("./db.server");
    const { data: actor, error } = await sbForAuth()
      .from("app_users")
      .select("role,name,district,program,node_type,node_name")
      .eq("email", email)
      .eq("active", true)
      .maybeSingle();
    if (error || !actor || !ROLES.has(actor.role as Role)) return null;

    return {
      email,
      role: actor.role as Role,
      name: actor.name ?? null,
      district: actor.district ?? null,
      program: actor.program ?? null,
      node_type: actor.node_type ?? null,
      node_name: actor.node_name ?? null,
    };
  } catch {
    return null;
  }
});
