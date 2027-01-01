import type { Role } from "@/auth/context";
import { instanceOf } from "@/lib/district-instance";

// Route prefixes each role may open. "*" = everything.
export const ROLE_ROUTES: Record<Role, string[]> = {
  admin: ["*"],
  voicera: ["/", "/review"],
  jfc: ["/user-level-analysis", "/", "/campaigns", "/review", "/ecosystem-view"],
  jfc_readonly: ["/user-level-analysis", "/", "/campaigns", "/review", "/ecosystem-view"],
  // UP partners: all UP data, read-only, same pages as read-only JFC.
  hhh: ["/user-level-analysis", "/", "/campaigns", "/review"],
  // Samadhan sees My Bluedots only: no Campaign Overview, Campaign Level Analysis or Transcripts & Call Review (Gaurav, 2026-12-30).
  // Users: they add Samadhan logins and reset those passwords themselves (Gaurav, 2026-12-31).
  samadhan: ["/user-level-analysis", "/users"],
  coordinator: ["/user-level-analysis", "/", "/campaigns", "/review"],
  owner: ["/user-level-analysis", "/", "/campaigns", "/review"],
  ecosystem: ["/ecosystem-view", "/user-level-analysis", "/"],
  user: ["/user-level-analysis", "/", "/campaigns", "/review"],
};

export const DEFAULT_LANDING: Record<Role, string> = {
  admin: "/user-level-analysis",
  voicera: "/",
  jfc: "/",
  jfc_readonly: "/user-level-analysis",
  hhh: "/user-level-analysis",
  samadhan: "/user-level-analysis",
  coordinator: "/user-level-analysis",
  owner: "/user-level-analysis",
  ecosystem: "/ecosystem-view",
  user: "/",
};

export function landingFor(role: Role | undefined, district?: string | null, email?: string | null): string {
  // The Results pilot login sees only /results.
  if (role && isResultsPilot(email)) return "/results";
  // JFC and user logins with a district (partners such as HHH and Samadhan) open My Bluedots first.
  if ((role === "jfc" || role === "user") && district) return "/user-level-analysis";
  return role ? DEFAULT_LANDING[role] ?? "/user-level-analysis" : "/login";
}

// "/" must match exactly (it's Campaign Overview), everything else is a prefix match.
export function canAccess(role: Role | undefined, pathname: string, district?: string | null): boolean {
  if (!role) return false;
  // Ghaziabad JFC login has no Ecosystem View (Gaurav, 2026-12-24); other JFCs keep it.
  if (role === "jfc" && /ghaz|^gzb$/i.test((district ?? "").trim()) && (pathname === "/ecosystem-view" || pathname.startsWith("/ecosystem-view/"))) return false;
  const allowed = ROLE_ROUTES[role] ?? [];
  if (allowed.includes("*")) return true;
  return allowed.some((r) =>
    r === "/" ? pathname === "/" : pathname === r || pathname.startsWith(r + "/")
  );
}

export const ATLAS_PILOT_EMAILS = new Set(["aryan@bluedots.com", "aryan@ekstepplus.org"]);
export function isAtlasPilot(email?: string | null) {
  return !!email && ATLAS_PILOT_EMAILS.has(email.trim().toLowerCase());
}
/** Read-only district logins: read-only JFC and the UP partners HHH and Samadhan. */
export function isDistrictReadOnly(role: string | null | undefined) {
  return role === "jfc_readonly" || role === "hhh" || role === "samadhan";
}
/** Logins whose campaign reads the server pins to Ghaziabad (mirrors campaignReadScope's ghaziabadScope). */
export function isGhaziabadScoped(role: string | null | undefined, district?: string | null) {
  return role === "hhh" || role === "samadhan" || (role === "jfc" && instanceOf(district) === "UP");
}
/** Logins syncProgramSnapshot accepts: read-only, VoiceEra and Ghaziabad-scoped logins are refused there. */
export function canSyncSnapshot(role: string | null | undefined, district?: string | null) {
  return !!role && !isDistrictReadOnly(role) && role !== "voicera" && !isGhaziabadScoped(role, district);
}
export function canAccessAtlas(role: Role | undefined, email?: string | null) {
  return role === "admin" || isAtlasPilot(email);
}

// Results (/results) is a pilot page for Gaurav's login only, whatever the role.
export const RESULTS_PILOT_EMAILS = new Set(["gaurav.khandelwal@ekstepplus.org"]);
export function isResultsPilot(email?: string | null) {
  return !!email && RESULTS_PILOT_EMAILS.has(email.trim().toLowerCase());
}
export function isResultsPilotRoute(pathname: string) {
  return pathname === "/results" || pathname.startsWith("/results/");
}
/** Pages the Results pilot login opens: its own, and People & Jobs, which other logins open too. */
export function pilotCanOpen(pathname: string) {
  return isResultsPilotRoute(pathname) || pathname === "/user-level-analysis";
}

/** Marks a Samadhan login whose password someone else chose: it must set its own before it gets a session.
 *  shortcut: kept in app_users.node_type, which Samadhan logins do not use, so no table change; give it its own column if other roles need it. */
export const TEMP_PASSWORD = "Temporary password";
