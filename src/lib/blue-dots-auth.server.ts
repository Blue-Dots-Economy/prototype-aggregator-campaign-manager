import { SignJWT, createRemoteJWKSet, jwtVerify } from "jose";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { instanceOf } from "./district-instance";
import { upProjectEnv } from "./db.server";

export function blueDotsClient(instance?: string) {
  // KA url and key only as a pair: one without the other would mix two projects' credentials.
  const ka = instance === "KA" && !!process.env.KA_SUPABASE_URL && !!process.env.KA_SUPABASE_SERVICE_ROLE_KEY;
  const up = upProjectEnv();
  const url = ka ? process.env.KA_SUPABASE_URL : up.url;
  const key = ka ? process.env.KA_SUPABASE_SERVICE_ROLE_KEY : up.key;
  if (!url || !key) throw new Error("Blue Dots source is unavailable");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function signingKey() {
  const secret = process.env.BD_SESSION_SECRET;
  if (!secret) throw new Error("Blue Dots session is unavailable");
  return new TextEncoder().encode(secret);
}
const VOICERA_FROM = "2026-12-02";
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
/** VoiceEra's fixed program/region/start date; a client may only narrow it (later dates, one campaign, one channel). */
export function voiceraScope<T extends object>(input: T): T {
  const i = input as Record<string, unknown>;
  return {
    ...input, program: "kkb", dataset: "kkb", state: "KA",
    cityCampaign: "Hubli-Dharwad",
    dateFrom: isDay(i.dateFrom) && i.dateFrom > VOICERA_FROM ? i.dateFrom : VOICERA_FROM,
    dateTo: isDay(i.dateTo) ? i.dateTo : null,
    campaignType: "all", campaign: typeof i.campaign === "string" && i.campaign ? i.campaign : null,
    channel: i.channel === "inbound" || i.channel === "outbound" ? i.channel : "all",
  };
}
/** UP partner and UP JFC logins read only Ghaziabad campaigns and calls (the only UP campaign city). A client may still narrow by date or campaign. */
export function ghaziabadScope<T extends object>(input: T): T {
  return { ...input, state: "GZB", cityCampaign: "Ghaziabad" };
}
/** Authenticate campaign reads and force VoiceEra's and the UP logins' server-side scope. */
export async function campaignReadScope<T extends object>(input: T): Promise<T> {
  const { verifySessionIdentity, isLegacyEmail } = await import("./write-auth.server");
  const { email, source } = await verifySessionIdentity(true);
  const { sbForAuth } = await import("./db.server");
  const client = sbForAuth();
  const { data: actor, error } = await client
    .from("app_users").select("role,district,active").eq("email", email).maybeSingle();
  if (error) throw new Error("Unable to verify read access.");
  if (actor) {
    if (actor.active !== true) throw new Error("Unauthorized");
    if (actor.role === "voicera") return voiceraScope(input);
    // Samadhan has People & Jobs and Users only (see ROLE_ROUTES): no campaign numbers, calls or transcripts.
    if (actor.role === "samadhan") throw new Error("Unauthorized");
    if (actor.role === "hhh" || (actor.role === "jfc" && instanceOf(actor.district) === "UP")) return ghaziabadScope(input);
    return input;
  }
  const { data: reviewer, error: reviewerError } = await client.from("reviewers").select("email").eq("email", email).maybeSingle();
  if (reviewerError) throw new Error("Unable to verify read access.");
  // A Keycloak-verified coordinator token is a real coordinator even without a registry row.
  if (!reviewer && !isLegacyEmail(email) && source !== "cm_tokens") throw new Error("Unauthorized");
  return input;
}
export async function issueBlueDotsSession(email: string) {
  const token = await new SignJWT({ email }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("12h").sign(signingKey());
  setCookie("bd_session", token, { httpOnly: true, secure: import.meta.env.PROD, sameSite: "lax", path: "/", maxAge: 43200 });
}
export const NO_MY_BLUEDOTS = "People & Jobs is not available for this sign-in yet";
const COORDINATOR_ISSUER = "https://auth-bluedots.bluedotseconomy.org/auth/realms/bluedots";
let coordinatorKeys: ReturnType<typeof createRemoteJWKSet> | undefined;
/** Claims of a Keycloak coordinator login (cm_tokens), only after the issuer's signature is verified; null if absent or invalid. */
async function verifiedCoordinator(): Promise<{ email: string | null; orgId: string | null; instance: "UP" | "KA" | null } | null> {
  const raw = getCookie("cm_tokens");
  if (!raw) return null;
  try {
    coordinatorKeys ??= createRemoteJWKSet(new URL(`${COORDINATOR_ISSUER}/protocol/openid-connect/certs`));
    const { getCoordinatorAccessToken } = await import("./coordinator-token.server");
    const { payload } = await jwtVerify(await getCoordinatorAccessToken(), coordinatorKeys, { issuer: COORDINATOR_ISSUER, algorithms: ["RS256"] });
    const email = typeof payload.email === "string" ? payload.email : typeof payload.preferred_username === "string" ? payload.preferred_username : null;
    const orgId = typeof payload.signalstack_org_id === "string" && payload.signalstack_org_id.trim() && payload.signalstack_org_id.length <= 150 ? payload.signalstack_org_id.trim() : null;
    const district = typeof payload.district === "string" ? payload.district : typeof payload.city_campaign === "string" ? payload.city_campaign : null;
    return { email: email?.trim().toLowerCase() || null, orgId, instance: instanceOf(district) };
  } catch {
    return null;
  }
}
export async function blueDotsScope(input: { instance: string; aggregatorId?: string | null; coordinatorId?: string | null }): Promise<{ instance: string; aggregatorId?: string | null; coordinatorId?: string | null; areaCoords?: string[] }> {
  const token = getCookie("bd_session");
  if (!token) {
    // Keycloak coordinators have no bd_session: they read only their own arm, in the district their verified token names.
    const coordinator = await verifiedCoordinator();
    if (!coordinator) throw new Error("Please sign in again to view Blue Dots");
    if (!coordinator.orgId || !coordinator.instance) throw new Error(NO_MY_BLUEDOTS);
    if (coordinator.email) {
      const { sbForAuth } = await import("./db.server");
      const { data: row, error } = await sbForAuth().from("app_users").select("active").eq("email", coordinator.email).maybeSingle();
      if (error || (row && row.active !== true)) throw new Error("Unauthorized");
    }
    if (coordinator.instance !== input.instance) throw new Error("Unauthorized district");
    return { ...input, coordinatorId: coordinator.orgId, aggregatorId: null };
  }
  const { payload } = await jwtVerify(token, signingKey(), { algorithms: ["HS256"] });
  if (typeof payload.email !== "string") throw new Error("Unauthorized");
  const { sbForAuth } = await import("./db.server");
  const { data: actor, error } = await sbForAuth().from("app_users").select("role,district,node_name,active").eq("email", payload.email).eq("active", true).maybeSingle();
  if (error || !actor) throw new Error("Unauthorized");
  if (actor.role === "admin") return input;
  // The Results pilot login reads People & Jobs like an admin: UP and Karnataka (Gaurav, 2027-01-02). Samadhan and JFC stay in their district.
  const { isResultsPilot } = await import("@/auth/permissions");
  if (isResultsPilot(payload.email)) return input;
  const instance = instanceOf(actor.district);
  if (!instance || instance !== input.instance) throw new Error("Unauthorized district");
  // A JFC login in UP reads only Ghaziabad and Noida coordinators: one named coordinator must be one of them, else every read is limited to them.
  if (actor.role === "jfc" && instance === "UP") {
    const { jfcAreaCoords } = await import("./district-extras.server");
    const area = await jfcAreaCoords(instance);
    if (input.coordinatorId) {
      if (!area.has(input.coordinatorId)) throw new Error("Unauthorized coordinator scope");
      return input;
    }
    return { ...input, areaCoords: [...area] };
  }
  // A user row with a district in app_users reads its district like a read-only JFC (reviewers without a row never get here).
  // HHH and Samadhan are UP partners: their district (Ghaziabad or UP) opens all of UP, read-only.
  if (actor.role === "jfc" || actor.role === "jfc_readonly" || actor.role === "user" || actor.role === "hhh" || actor.role === "samadhan") return input;
  if (actor.role === "owner" && actor.node_name) return { ...input, aggregatorId: actor.node_name };
  if (actor.role === "coordinator" && actor.node_name) return { ...input, coordinatorId: actor.node_name, aggregatorId: null };
  throw new Error("Unauthorized");
}