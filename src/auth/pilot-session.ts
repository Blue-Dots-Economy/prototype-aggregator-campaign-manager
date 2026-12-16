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
