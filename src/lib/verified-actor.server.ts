// Server-only. The email from the signed session, remembered for the current request only,
// so the Supabase project chooser never trusts the browser-written rozgar_auth cookie.
import { getRequest } from "@tanstack/react-start/server";

const verified = new WeakMap<object, string>();

function currentRequest(): object | null {
  try { return getRequest() ?? null; } catch { return null; }
}

/** Called after the bd_session (or coordinator) credential has been verified. */
export function rememberVerifiedEmail(email: string): void {
  const req = currentRequest();
  if (req) verified.set(req, email);
}

/** The verified email for this request, or null when nothing was verified yet. */
export function verifiedEmail(): string | null {
  const req = currentRequest();
  return req ? verified.get(req) ?? null : null;
}
