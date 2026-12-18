import { setCookie, getCookie } from "@tanstack/react-start/server";

export const UAT_TOKEN_URL = "https://auth-bluedots.bluedotseconomy.org/auth/realms/bluedots/protocol/openid-connect/token";
export const CM_CLIENT_ID = "campaign-manager";

export interface CmSession {
  access_token: string;
  refresh_token: string | null;
  expires_at: number;
  org_id?: string;
  aggregator_id?: string;
}

async function refreshCoordinatorToken(refreshToken: string): Promise<{ access_token: string; refresh_token?: string; expires_in?: number }> {
  const secret = process.env.CM_UAT_CLIENT_SECRET;
  if (!secret) throw new Error("CM_UAT_CLIENT_SECRET not set");
  const body = new URLSearchParams({ grant_type: "refresh_token", client_id: CM_CLIENT_ID, client_secret: secret, refresh_token: refreshToken });
  const res = await fetch(UAT_TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
  if (!res.ok) throw new Error(`refresh ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as { access_token: string; refresh_token?: string; expires_in?: number };
}
// A page fires several server calls at once; they share one refresh so a rotated refresh token is not reused.
const inFlight = new Map<string, Promise<{ access_token: string; refresh_token?: string; expires_in?: number }>>();
function refreshOnce(refreshToken: string) {
  let p = inFlight.get(refreshToken);
  if (!p) {
    p = refreshCoordinatorToken(refreshToken);
    inFlight.set(refreshToken, p);
    // Kept a minute so calls that still carry the old cookie get the same new token.
    p.finally(() => setTimeout(() => inFlight.delete(refreshToken), 60_000)).catch(() => {});
  }
  return p;
}

// Reads the coordinator session cookie; refreshes the access token (and re-stores the cookie) if it's within 30s of expiry.
export async function getCoordinatorAccessToken(): Promise<string> {
  const raw = getCookie("cm_tokens");
  if (!raw) throw new Error("Not signed in as a coordinator.");
  let sess: CmSession;
  try { sess = JSON.parse(raw) as CmSession; } catch { throw new Error("Invalid coordinator session — please sign in again."); }
  // No expires_at: nothing to refresh by; the token's own exp is still checked by its verifier.
  if (sess.access_token && (!sess.expires_at || Date.now() < sess.expires_at - 30_000)) return sess.access_token;
  if (!sess.refresh_token) throw new Error("Coordinator session expired — please sign in again.");
  const tok = await refreshOnce(sess.refresh_token);
  const updated: CmSession = { ...sess, access_token: tok.access_token, refresh_token: tok.refresh_token ?? sess.refresh_token, expires_at: Date.now() + (tok.expires_in ?? 300) * 1000 };
  try { setCookie("cm_tokens", JSON.stringify(updated), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 8 }); } catch (e) { console.error("re-store cm_tokens failed", e); }
  return tok.access_token;
}
