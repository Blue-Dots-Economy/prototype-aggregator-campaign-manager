import { getCookie } from "@tanstack/react-start/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { TEMP_PASSWORD } from "@/auth/permissions";
import { assertWritableRole } from "@/auth/write-policy";

const LEGACY_EMAILS = ["admin@bluedots.com", "sanketika@bluedots.com", "aggregator-coordinator@bluedots.com", "aggregator-owner@bluedots.com", "ecosystem@bluedots.com"];
const COORDINATOR_ISSUER = "https://auth-bluedots.bluedotseconomy.org/auth/realms/bluedots";

export function isLegacyEmail(email: string): boolean {
  return LEGACY_EMAILS.includes(email);
}

/** Verify the server-issued login credential, never the browser-written role session. */
export async function verifySessionEmail(allowCoordinator = false): Promise<string> {
  return (await verifySessionIdentity(allowCoordinator)).email;
}

// Kept across calls so jose's key cache survives; a fresh set refetched the keys on every call.
let coordinatorKeys: ReturnType<typeof createRemoteJWKSet> | undefined;
/** Like verifySessionEmail, but also says which verified credential supplied the identity. */
export async function verifySessionIdentity(allowCoordinator = false): Promise<{ email: string; source: "bd_session" | "cm_tokens" }> {
  const token = getCookie("bd_session");
  const coordinator = allowCoordinator && !token ? getCookie("cm_tokens") : undefined;
  if (!token && !coordinator) throw new Error("Please sign in again");
  try {
    const { payload } = token
      ? await jwtVerify(token, new TextEncoder().encode(process.env.BD_SESSION_SECRET ?? ""), { algorithms: ["HS256"] })
      : await jwtVerify(
          // Refreshed when near expiry (Keycloak tokens last ~5 minutes); the result is still verified below.
          await (await import("./coordinator-token.server")).getCoordinatorAccessToken(),
          (coordinatorKeys ??= createRemoteJWKSet(new URL(`${COORDINATOR_ISSUER}/protocol/openid-connect/certs`))),
          { issuer: COORDINATOR_ISSUER, algorithms: ["RS256"] },
        );
    const email = typeof payload.email === "string"
      ? payload.email
      : (typeof payload.preferred_username === "string" ? payload.preferred_username : undefined);
    if (!email) throw new Error("Missing email");
    const verified = email.trim().toLowerCase();
    await rememberForProjectChoice(verified);
    return { email: verified, source: token ? "bd_session" : "cm_tokens" };
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const message = error instanceof Error ? error.message : "";
    // A failed network/key refresh is not proof that the credential expired.
    if (error instanceof TypeError || code === "ERR_JWKS_TIMEOUT" || /fetch failed|network|refresh (?:5\d\d|429)|not set/i.test(message)) {
      throw new Error("Unable to verify session right now.");
    }
    throw new Error("Please sign in again");
  }
}

/** Lets db.server pick the Supabase project from this verified email; failure only means the default project. */
async function rememberForProjectChoice(email: string): Promise<void> {
  try { (await import("./db.server")).rememberVerifiedEmail(email); } catch { /* default project */ }
}

async function findActor(email: string) {
  const { sbForAuth } = await import("./db.server");
  const client = sbForAuth();
  const result = await client.from("app_users").select("role,active").eq("email", email).maybeSingle();
  return { client, ...result };
}

export async function requireAdmin(): Promise<string> {
  let email: string;
  try {
    email = await verifySessionEmail();
  } catch {
    throw new Error("Unauthorized");
  }
  const { data: actor, error } = await findActor(email);
  if (error || !actor || actor.active !== true || actor.role !== "admin") throw new Error("Unauthorized");
  return email;
}

export async function requireSessionRead(): Promise<string> {
  const { email, source } = await verifySessionIdentity(true);
  const { client, data: actor, error } = await findActor(email);
  if (error) throw new Error("Unable to verify read access.");
  if (actor) {
    if (actor.active !== true) throw new Error("Unauthorized");
    return email;
  }
  const { data: reviewer, error: reviewerError } = await client.from("reviewers").select("email").eq("email", email).maybeSingle();
  if (reviewerError) throw new Error("Unable to verify read access.");
  // A Keycloak-verified coordinator token is a real coordinator even without a registry row.
  if (!reviewer && !LEGACY_EMAILS.includes(email) && source !== "cm_tokens") throw new Error("Unauthorized");
  return email;
}

export async function requireWriteAccess(): Promise<string> {
  const email = await verifySessionEmail();
  const { client, data: actor, error } = await findActor(email);
  if (error) throw new Error("Unable to verify write access.");
  if (actor) {
    if (actor.active !== true) throw new Error("Unauthorized");
    assertWritableRole(actor.role);
    return email;
  }
  const { data: reviewer, error: reviewerError } = await client.from("reviewers").select("email").eq("email", email).maybeSingle();
  if (reviewerError) throw new Error("Unable to verify write access.");
  if (!reviewer && !LEGACY_EMAILS.includes(email)) throw new Error("Unauthorized");
  return email;
}

/** Launch and unmasked batch contacts are restricted to active registry admins/JFCs. */
export async function requireLaunch(): Promise<string> {
  let email: string;
  try { email = await verifySessionEmail(); } catch { throw new Error("Unauthorized"); }
  const { data: actor, error } = await findActor(email);
  if (error || !actor || actor.active !== true || !["admin", "jfc"].includes(actor.role)) throw new Error("Unauthorized");
  return email;
}

/** Samadhan managers whose logins were added without a password: each creates their own at the next sign-in. Once one is saved, this has no effect.
 *  Kept in a server file so the browser code never names a login that can still be claimed. */
export const CREATE_PASSWORD_EMAILS = new Set(["ashish@samadhan.group", "anurag@samadhan.group"]);

/** Samadhan logins manage Samadhan logins. A login without a password opens for anyone who knows its email, so it cannot. */
export async function requireSamadhanManager(): Promise<{ email: string; district: string | null }> {
  let email: string;
  try { email = await verifySessionEmail(); } catch { throw new Error("Unauthorized"); }
  const { sbForAuth } = await import("./db.server");
  const { data: actor, error } = await sbForAuth().from("app_users").select("role,active,district,password_hash,node_type").eq("email", email).maybeSingle();
  if (error || !actor || actor.active !== true || actor.role !== "samadhan") throw new Error("Unauthorized");
  if (!actor.password_hash) throw new Error(CREATE_PASSWORD_EMAILS.has(email)
    ? "Your login has no password yet, so it cannot manage users. Sign out and sign in again to create one."
    : "Your login has no password yet, so it cannot manage users. Ask a Blue Dots admin to set one in Settings, Users & Roles.");
  if (actor.node_type === TEMP_PASSWORD) throw new Error("Your password was reset. Sign out, sign in with the new one and set your own.");
  return { email, district: actor.district };
}
