import type { Role } from "@/auth/context";
import { canAccess, canAccessAtlas, isResultsPilot, isResultsPilotRoute, landingFor, pilotCanOpen } from "@/auth/permissions";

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
const LOW_RISK_ROLES = ["user", "coordinator", "jfc_readonly", "hhh", "samadhan", "voicera"];

/**
 * Should a session found in browser storage be restored on refresh? Admin and other roles are cleared
 * only when the server answers that the signed bd_session cookie (12h) is gone or belongs to another
 * email. A failed check (network blip) keeps the session: every server call re-checks the cookie.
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
    return true;
  }
}

/** Where to go after sign-in: the deep link the user was sent away from, if their login may open it, else their landing page. */
export function postLoginPath(
  session: { role: Role; district?: string | null; email: string },
  redirect?: unknown,
): string {
  const landing = landingFor(session.role, session.district, session.email);
  // Internal paths only: no "//host", no backslash tricks, no bouncing back to a sign-in page.
  if (typeof redirect !== "string" || !redirect.startsWith("/") || redirect.startsWith("//") || redirect.includes("\\")) return landing;
  // The redirect may carry a ?query; access rules look at the path only.
  const path = redirect.split(/[?#]/)[0];
  // A bare "/" is just the site address, not a deep link: open the landing page (My Bluedots) instead of Campaign Overview.
  if (path === "/" || path === "/login" || path === "/auth/callback" || path === "/coordinator-login") return landing;
  // Same rule as AuthGate in __root.tsx.
  const isAtlas = path === "/atlas" || path.startsWith("/atlas/");
  const allowed = isAtlas
    ? canAccessAtlas(session.role, session.email)
    : isResultsPilot(session.email)
      ? pilotCanOpen(path)
      : !isResultsPilotRoute(path) && canAccess(session.role, path, session.district);
  return allowed ? redirect : landing;
}
