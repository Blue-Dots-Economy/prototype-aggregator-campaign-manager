// Server-only. Per-actor Supabase project selection. Default = CURRENT project (fail-safe).
// Never import this from client code. Use sbForAuth() (not sbFor) on auth/login paths.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getRequest } from "@tanstack/react-start/server";

export const SWITCH_EMAILS = new Set(["vineela@bluedots.com"]);
const OPTS = { auth: { persistSession: false, autoRefreshToken: false } } as const;

// Global cutover flag. When ROZGAR_CUTOVER is truthy AND the new project's env is present,
// ALL traffic routes to the new project (not just pilot emails). Absent/false => current
// behavior (pilot-only). Flip = set the ROZGAR_CUTOVER secret; rollback = unset it.
function cutoverOn(): boolean {
  const v = (process.env.ROZGAR_CUTOVER || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}
function programCutoverOn(program?: string): boolean {
  if (!program) return false;
  const key = `ROZGAR_CUTOVER_${program.toUpperCase()}`;
  const v = (process.env[key] || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}
export function upProjectEnv(): { url?: string; key?: string } {
  const url = process.env.GZB_SUPABASE_URL;
  const key = process.env.GZB_SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return { url, key };
  return { url: process.env.NEW_SUPABASE_URL, key: process.env.NEW_SUPABASE_SERVICE_ROLE_KEY };
}
function newEnvPresent(): boolean {
  const { url, key } = upProjectEnv();
  return !!(url && key);
}

// Service-role clients hold no per-user state (no session), so one per project is reused across
// requests instead of building a new client for every query (supabaseAdmin is a singleton too).
const clients = new Map<string, SupabaseClient>();
function cachedClient(url: string, key: string): SupabaseClient {
  const id = `${url}\n${key}`;
  let c = clients.get(id);
  if (!c) clients.set(id, (c = createClient(url, key, OPTS)));
  return c;
}
function currentClient(): SupabaseClient {
  return cachedClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}
function secondClient(): SupabaseClient | null {
  const { url, key } = upProjectEnv();
  if (!url || !key) return null;
  return cachedClient(url, key);
}
// KA source project (esbp / campaign-manager-ka). Holds the Karnataka (Hubli-Dharwad) KKB
// data plus a ported read model (call_rows view + aggregate RPCs). KA-scoped KKB reads come
// from here — see sbForRead. Gated on KA_SUPABASE_SERVICE_ROLE_KEY: absent => no-op (reads
// stay on the existing project, so GZB/all are untouched).
function kaReadClient(): SupabaseClient | null {
  const url = process.env.KA_SUPABASE_URL;
  const key = process.env.KA_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return cachedClient(url, key);
}
// Only the signed-session email counts; the client-written rozgar_auth cookie can be forged.
// write-auth records it per request after verifying bd_session; before that (or on cron paths)
// this is null, so reads stay on the current project.
const verifiedByRequest = new WeakMap<object, string>();
function currentRequest(): object | null {
  try { return getRequest() ?? null; } catch { return null; }
}
export function rememberVerifiedEmail(email: string): void {
  const req = currentRequest();
  if (req) verifiedByRequest.set(req, email);
}
function actorEmail(): string | null {
  const req = currentRequest();
  return req ? verifiedByRequest.get(req) ?? null : null;
}
/** True when the current actor should read/write the second project:
 *  cutover ON (everyone) OR a pilot email — and only if the new env is present. */
export function usesSecondProject(program?: string): boolean {
  try {
    if (!newEnvPresent()) return false;
    if (cutoverOn()) return true;                 // global cutover (all programs)
    if (programCutoverOn(program)) return true;   // per-program cutover
    const email = actorEmail();
    return !!(email && SWITCH_EMAILS.has(email)); // pilot emails (vineela)
  } catch { return false; }
}
/** Admin Supabase client for the current actor. Default = CURRENT project. */
export function sbFor(program?: string): SupabaseClient {
  try {
    if (usesSecondProject(program)) {
      const second = secondClient();
      if (second) return second;
    }
  } catch { /* fall through to current */ }
  return currentClient();
}
/** Read-path selector that also honours the read REGION. KA-scoped KKB reads come from the KA
 *  project (esbp, which carries the Hubli-Dharwad data); every other read keeps the existing
 *  per-actor/per-program routing (sbFor). `region` is the already-verified scope value
 *  ("KA"/"GZB"/"all") set server-side by campaignReadScope — never raw client input. */
export function sbForRead(program?: string, region?: string): SupabaseClient {
  try {
    if (program === "kkb" && region === "KA") {
      const ka = kaReadClient();
      if (ka) return ka;
    }
  } catch { /* fall through to sbFor */ }
  return sbFor(program);
}
/** Project selector for AUTH/LOGIN paths (no actor cookie exists yet), so it must be
 *  flag-based only. New project when cutover is ON and its env is present; else current. */
export function sbForAuth(): SupabaseClient {
  try {
    if (cutoverOn() && newEnvPresent()) {
      const second = secondClient();
      if (second) return second;
    }
  } catch { /* fall through to current */ }
  return currentClient();
}
