import { SignJWT, jwtVerify } from "jose";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";

export function blueDotsClient(instance?: string) {
  const ka = instance === "KA";
  const url = (ka ? process.env.KA_SUPABASE_URL : undefined) ?? process.env.NEW_SUPABASE_URL;
  const key = (ka ? process.env.KA_SUPABASE_SERVICE_ROLE_KEY : undefined) ?? process.env.NEW_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Blue Dots source is unavailable");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function signingKey() {
  const secret = process.env.BD_SESSION_SECRET;
  if (!secret) throw new Error("Blue Dots session is unavailable");
  return new TextEncoder().encode(secret);
}
/** Authenticate campaign reads and force VoiceEra's server-side scope. */
export async function campaignReadScope<T extends object>(input: T): Promise<T> {
  const { verifySessionEmail, isLegacyEmail } = await import("./write-auth.server");
  const email = await verifySessionEmail(true);
  const { sbForAuth } = await import("./db.server");
  const client = sbForAuth();
  const { data: actor, error } = await client
    .from("app_users").select("role,active").eq("email", email).maybeSingle();
  if (error) throw new Error("Unable to verify read access.");
  if (actor) {
    if (actor.active !== true) throw new Error("Unauthorized");
    if (actor.role !== "voicera") return input;
    return {
      ...input, program: "kkb", dataset: "kkb", state: "KA",
      cityCampaign: "Hubli-Dharwad", dateFrom: "2026-12-02", dateTo: null,
      campaignType: "all", campaign: null, channel: "all",
    };
  }
  const { data: reviewer, error: reviewerError } = await client.from("reviewers").select("email").eq("email", email).maybeSingle();
  if (reviewerError) throw new Error("Unable to verify read access.");
  if (!reviewer && !isLegacyEmail(email)) throw new Error("Unauthorized");
  return input;
}
export async function issueBlueDotsSession(email: string) {
  const token = await new SignJWT({ email }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("12h").sign(signingKey());
  setCookie("bd_session", token, { httpOnly: true, secure: import.meta.env.PROD, sameSite: "lax", path: "/", maxAge: 43200 });
}
async function validateCoordinatorOrg<T extends { instance: string; aggregatorId?: string | null; coordinatorId?: string | null }>(input: T): Promise<T> {
  if (!input.aggregatorId || !input.coordinatorId) return input;
  const { data, error } = await blueDotsClient(input.instance)
    .from("bluedot_aggregators").select("org_id").eq("id", input.coordinatorId).maybeSingle();
  if (error || !data || data.org_id !== input.aggregatorId) throw new Error("Unauthorized coordinator scope");
  return input;
}

export async function blueDotsScope(input: { instance: string; aggregatorId?: string | null; coordinatorId?: string | null }) {
  const token = getCookie("bd_session");
  if (!token) throw new Error("Please sign in again to view Blue Dots");
  const { payload } = await jwtVerify(token, signingKey(), { algorithms: ["HS256"] });
  if (typeof payload.email !== "string") throw new Error("Unauthorized");
  const { sbForAuth } = await import("./db.server");
  const { data: actor, error } = await sbForAuth().from("app_users").select("role,district,node_name,active").eq("email", payload.email).eq("active", true).maybeSingle();
  if (error || !actor) throw new Error("Unauthorized");
  if (actor.role === "admin") return validateCoordinatorOrg(input);
  const districts: Record<string, string> = { Ghaziabad: "UP", GZB: "UP", UP: "UP", "Hubli-Dharwad": "KA", Dharwad: "KA", Karnataka: "KA", KA: "KA" };
  const instance = districts[actor.district ?? ""];
  if (!instance || instance !== input.instance) throw new Error("Unauthorized district");
  if (actor.role === "jfc" || actor.role === "jfc_readonly") return validateCoordinatorOrg(input);
  if (actor.role === "owner" && actor.node_name) return validateCoordinatorOrg({ ...input, aggregatorId: actor.node_name });
  if (actor.role === "coordinator" && actor.node_name) return { ...input, coordinatorId: actor.node_name, aggregatorId: null };
  throw new Error("Unauthorized");
}