import type { Role } from "@/auth/context";

// Route prefixes each role may open. "*" = everything.
export const ROLE_ROUTES: Record<Role, string[]> = {
  admin: ["*"],
  voicera: ["/", "/results", "/review"],
  jfc: ["/user-level-analysis", "/", "/results", "/campaigns", "/review", "/bot-doctor", "/launch", "/ecosystem-view", "/cm-test"],
  jfc_readonly: ["/user-level-analysis", "/", "/results", "/campaigns", "/review", "/bot-doctor", "/ecosystem-view"],
  coordinator: ["/user-level-analysis", "/", "/results", "/campaigns", "/review"],
  owner: ["/user-level-analysis", "/", "/results", "/campaigns", "/review"],
  ecosystem: ["/ecosystem-view", "/user-level-analysis", "/", "/results"],
  user: ["/user-level-analysis", "/", "/results", "/campaigns", "/review"],
};

export const DEFAULT_LANDING: Record<Role, string> = {
  admin: "/user-level-analysis",
  voicera: "/",
  jfc: "/",
  jfc_readonly: "/user-level-analysis",
  coordinator: "/user-level-analysis",
  owner: "/user-level-analysis",
  ecosystem: "/ecosystem-view",
  user: "/",
};

export function landingFor(role: Role | undefined, email?: string | null, district?: string | null): string {
  if (role && isBlueDotsV2Pilot(email) && canAccess(role, "/home", email)) return "/home";
  // JFC and user logins with a district (partners such as HHH and Samadhan) open My Bluedots first.
  if ((role === "jfc" || role === "user") && district) return "/user-level-analysis";
  return role ? DEFAULT_LANDING[role] ?? "/user-level-analysis" : "/login";
}

// Pages added for Gaurav's pilot. Only his login opens them, whatever the role.
export const PILOT_ONLY_ROUTES = ["/home", "/city", "/bots", "/results", "/calls", "/bot-doctor", "/tonight", "/autopilot", "/settings/autopilot", "/data", "/glossary", "/campaigns/batch"];
export function isPilotOnlyRoute(pathname: string): boolean {
  return PILOT_ONLY_ROUTES.some((r) => pathname === r || pathname.startsWith(r + "/"));
}

// "/" must match exactly (it's Campaign Overview), everything else is a prefix match.
// Pass the login email: without the pilot email, pilot-only pages are refused.
export function canAccess(role: Role | undefined, pathname: string, email?: string | null): boolean {
  if (!role) return false;
  if (isPilotOnlyRoute(pathname) && !isBlueDotsV2Pilot(email)) return false;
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
export const BLUEDOTS_V2_PILOT_EMAILS = new Set(["gaurav.khandelwal@ekstepplus.org"]);
export function isBlueDotsV2Pilot(email?: string | null) {
  return !!email && BLUEDOTS_V2_PILOT_EMAILS.has(email.trim().toLowerCase());
}
export function canAccessAtlas(role: Role | undefined, email?: string | null) {
  return role === "admin" || isAtlasPilot(email);
}
