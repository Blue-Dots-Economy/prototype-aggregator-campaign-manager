export const PILOT_SESSION_NOTICE_KEY = "rozgar-pilot-session-expired";
export const PILOT_SESSION_NOTICE = "Your session expired, please sign in again.";

/**
 * A hint only: "Unauthorized" is also thrown for scope mismatches (wrong district, wrong node),
 * which are not session expiry. Never log out on this alone; confirm with pilotSessionLost.
 */
export function isPilotSessionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return /please sign in again|unauthorized|jwt\s*expired|jwtexpired|"exp" claim|session.*(?:expired|missing)|(?:expired|missing).*session/i.test(message);
}

/** True only when the server confirms there is no valid signed session. A failed check keeps the user signed in. */
export async function pilotSessionLost(fetchServer: () => Promise<object | null>): Promise<boolean> {
  try {
    return (await fetchServer()) === null;
  } catch {
    return false;
  }
}

/** Roles that have always restored from browser storage alone (UI only; every server call re-checks the signed cookie). */
const LOW_RISK_ROLES = ["user", "coordinator", "jfc_readonly", "voicera"];

/**
 * Should a session found in browser storage be restored on refresh? Admin and other roles restore
 * only when the server confirms the signed bd_session cookie (12h) is valid for the same email,
 * so a refresh keeps you signed in but a stale or shared browser does not.
 */
export async function canRestoreStoredSession(
  stored: { email?: unknown; role?: unknown } | null,
  checkServer: () => Promise<{ alive: boolean; email?: string }>,
): Promise<boolean> {
  if (!stored || typeof stored.email !== "string" || typeof stored.role !== "string") return false;
  if (LOW_RISK_ROLES.includes(stored.role)) return true;
  try {
    const res = await checkServer();
    return res.alive && res.email === stored.email.trim().toLowerCase();
  } catch {
    return false;
  }
}
