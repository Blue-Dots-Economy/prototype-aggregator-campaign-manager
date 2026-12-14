import { isBlueDotsV2Pilot } from "@/auth/permissions";
import type { Role, Session } from "@/auth/context";

export const PILOT_SESSION_NOTICE_KEY = "rozgar-pilot-session-expired";
export const PILOT_SESSION_NOTICE = "Your session expired, please sign in again.";

export type PilotServerSession = {
  email: string;
  role: Role;
  name: string | null;
  district: string | null;
  program: string | null;
  node_type: string | null;
  node_name: string | null;
};

/** Only a pilot's server-verified registry session may replace the stored browser session. */
export async function resolvePilotHydration(
  stored: unknown,
  fetchServer: () => Promise<PilotServerSession | null>,
): Promise<Session | null> {
  if (!stored || typeof stored !== "object") return null;
  const storedEmail = (stored as { email?: unknown }).email;
  if (typeof storedEmail !== "string" || !isBlueDotsV2Pilot(storedEmail)) return null;

  let verified: PilotServerSession | null;
  try {
    verified = await fetchServer();
  } catch {
    // Network blip: keep the stored session as a UI hint only. Server calls still need the signed cookie.
    const st = stored as Partial<Session>;
    if (typeof st.role !== "string") return null;
    return {
      email: storedEmail.trim().toLowerCase(),
      role: st.role,
      name: st.name ?? null,
      district: st.district ?? null,
      program: st.program ?? null,
      nodeType: st.nodeType ?? null,
      nodeName: st.nodeName ?? null,
    };
  }
  // Pilot accounts (including a pilot admin) restore only from the signed httpOnly cookie plus an active registry row.
  if (!verified || !isBlueDotsV2Pilot(verified.email)) return null;
  return {
    email: verified.email.trim().toLowerCase(),
    role: verified.role,
    name: verified.name,
    district: verified.district,
    program: verified.program,
    nodeType: verified.node_type,
    nodeName: verified.node_name,
  };
}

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
