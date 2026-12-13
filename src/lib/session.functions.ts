import { createServerFn } from "@tanstack/react-start";
import { deleteCookie } from "@tanstack/react-start/server";

export const endSession = createServerFn({ method: "POST" }).handler(async () => {
  deleteCookie("bd_session", { path: "/" });
  deleteCookie("cm_tokens", { path: "/" });
  return { ok: true as const };
});
