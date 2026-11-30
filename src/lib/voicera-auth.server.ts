// src/lib/voicera-auth.server.ts
//
// VoicEra service auth for the Karnataka (KA) voice platform.
// The master X-API-Key NEVER rides an individual call — it only mints a
// short-lived, org-scoped bot JWT via POST /api/v1/users/bot/token. Every
// other VoicEra request uses `Authorization: Bearer <jwt>`.
//
// Secrets (set server-side; the value never appears in code or chat):
//   VOICERA_API_KEY   the shared X-API-Key (INTERNAL_API_KEY) — the master key
//   VOICERA_ORG_ID    the KA organisation id
//   VOICERA_BASE_URL  defaults to https://demos.voicera.world
//
// KA only. UP (Ghaziabad) stays on Raya — nothing here touches it.

function baseUrl(): string {
  return (process.env['VOICERA_BASE_URL'] ?? "https://demos.voicera.world").replace(/\/+$/, "");
}
const PREFIX = "/api/v1";

type Cached = { token: string; expiresAt: number };
let cache: Cached | null = null;

// Tokens live ~2h. Refresh a few minutes early so an in-flight request never
// crosses the boundary.
const TTL_MS = 100 * 60 * 1000; // 100 min — safely under the 2h expiry

function creds() {
  const key = process.env['VOICERA_API_KEY'];
  const orgId = process.env['VOICERA_ORG_ID'];
  if (!key || !orgId) throw new Error("VoicEra is not configured (VOICERA_API_KEY / VOICERA_ORG_ID)");
  return { key, orgId };
}

async function mintToken(): Promise<string> {
  const { key, orgId } = creds();
  const res = await fetch(`${baseUrl()}${PREFIX}/users/bot/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": key },
    body: JSON.stringify({ org_id: orgId }),
    redirect: "error",
  });
  if (!res.ok) {
    throw new Error(`VoicEra token mint failed: ${res.status}`);
  }
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("VoicEra token response had no access_token");
  cache = { token: json.access_token, expiresAt: Date.now() + TTL_MS };
  return json.access_token;
}

export async function voiceraToken(): Promise<string> {
  if (cache && Date.now() < cache.expiresAt) return cache.token;
  return mintToken();
}

/**
 * Authenticated VoicEra request. Pass a path under /api/v1 (e.g. "/campaign/")
 * or an absolute path on the configured VoicEra origin. On a 401 it re-mints
 * the token once and retries.
 */
export async function voiceraFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const base = baseUrl();
  const url = path.startsWith("http") ? path : `${base}${path.startsWith(PREFIX) ? path : PREFIX + path}`;
  if (new URL(url).origin !== new URL(base).origin) {
    throw new Error("VoicEra requests must use the configured origin");
  }
  const call = async () => {
    const token = await voiceraToken();
    const headers = new Headers(init.headers);
    headers.delete("X-API-Key");
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(url, { ...init, headers, redirect: "error" });
  };
  let res = await call();
  if (res.status === 401) {
    cache = null; // force a fresh token and retry once
    res = await call();
  }
  return res;
}