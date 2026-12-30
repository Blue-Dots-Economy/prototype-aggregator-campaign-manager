import { createServerFn } from "@tanstack/react-start";
import { deleteCookie } from "@tanstack/react-start/server";

export const endSession = createServerFn({ method: "POST" }).handler(async () => {
  deleteCookie("bd_session", { path: "/" });
  deleteCookie("cm_tokens", { path: "/" });
  return { ok: true as const };
});

/** True while a signed login credential (bd_session or a verified coordinator token) is still valid. */
export const fetchSessionAlive = createServerFn({ method: "GET" }).handler(async () => {
  const { verifySessionEmail } = await import("./write-auth.server");
  try {
    const email = await verifySessionEmail(true);
    return { alive: true as const, email };
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "Please sign in again") throw error;
    return { alive: false as const };
  }
});
