import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BookOpen,
  Bot,
  Home,
  MapPin,
  Scale,
  CalendarClock,
  Database,
  Headphones,
  LayoutDashboard,
  Megaphone,
  PhoneCall,
  Radio,
  Rocket,
  Settings,
  Stethoscope,
  Users,
} from "lucide-react";
import type { Role } from "@/auth/context";
import { canAccess, isBlueDotsV2Pilot } from "@/auth/permissions";

export type NavTab = { to: string; label: string };
export type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: string;
  /** Pages shown as a tab strip under this group (pilot nav only). */
  tabs?: NavTab[];
  /** Extra path prefixes that belong to this group without a tab of their own. */
  match?: string[];
};
export type NavSection = { label: string; items: NavItem[] };

// Grouped by the job: overview, running campaigns, results and bot health, reach, admin.
const SECTIONS: NavSection[] = [
  {
    label: "Overview",
    items: [
      { to: "/home", label: "Home", icon: Home },
      { to: "/city/ghaziabad", label: "Ghaziabad", icon: MapPin },
      { to: "/city/hubli-dharwad", label: "Hubli-Dharwad", icon: MapPin },
      { to: "/bots", label: "Bots", icon: Bot },
      { to: "/user-level-analysis", label: "My Bluedots", icon: Users },
      { to: "/ecosystem-view", label: "Supply and demand", icon: Scale },
      { to: "/live-jobs", label: "Live jobs", icon: Radio },
      { to: "/", label: "Campaign overview", icon: LayoutDashboard },
      { to: "/calls", label: "Calls overview", icon: PhoneCall },
    ],
  },
  {
    label: "Campaigns",
    items: [
      { to: "/tonight", label: "Call Planner", icon: CalendarClock },
      { to: "/campaigns", label: "Campaigns", icon: Megaphone },
      { to: "/launch", label: "Campaign Launcher", icon: Rocket },
    ],
  },
  {
    label: "Results",
    items: [
      { to: "/results", label: "Call Scorecard", icon: BarChart3 },
      { to: "/review", label: "Call Checker", icon: Headphones },
      { to: "/bot-doctor", label: "Bot Doctor", icon: Stethoscope },
    ],
  },
  {
    label: "Admin",
    items: [
      { to: "/data", label: "Sync Keeper", icon: Database },
      { to: "/glossary", label: "Definitions", icon: BookOpen },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

// Pilot nav: five groups; related pages are tabs inside each group, so no page is lost.
const PILOT_GROUPS: NavItem[] = [
  {
    to: "/home", label: "Home", icon: Home,
    tabs: [
      { to: "/home", label: "Overview" },
      { to: "/calls", label: "Calls overview" },
      { to: "/results", label: "Call Scorecard" },
      { to: "/city/ghaziabad", label: "Ghaziabad" },
      { to: "/city/hubli-dharwad", label: "Hubli-Dharwad" },
    ],
  },
  {
    to: "/campaigns", label: "Campaigns", icon: Megaphone,
    tabs: [
      { to: "/campaigns", label: "All campaigns" },
      { to: "/tonight", label: "Today's plan" },
      { to: "/launch", label: "New campaign" },
    ],
    match: ["/autopilot"],
  },
  { to: "/user-level-analysis", label: "My Bluedots", icon: Users },
  {
    to: "/bots", label: "Bots", icon: Bot,
    tabs: [
      { to: "/bots", label: "Bots" },
      { to: "/review", label: "Call Checker" },
      { to: "/bot-doctor", label: "Bot Doctor" },
    ],
  },
  {
    to: "/settings", label: "Settings", icon: Settings,
    tabs: [
      { to: "/settings", label: "Settings" },
      { to: "/data", label: "Sync Keeper" },
      { to: "/glossary", label: "Definitions" },
    ],
  },
];

// Voicera sees only the overview and call review; only admin and JFC launch directly.
const VOICERA_ITEMS = new Set(["/", "/review"]);
const LAUNCH_ROLES = new Set<Role>(["admin", "jfc"]);

// Nav links hidden for one person, keyed by lower-cased email. This changes only which
// links render — routes, roles and permissions are untouched.
export const NAV_HIDDEN_FOR: Record<string, string[]> = {
  "gaurav.khandelwal@ekstepplus.org": ["/atlas", "/"],
};

// Nav links shown only to these emails (lower-cased). Everyone else keeps the links they had.
export const NAV_ONLY_FOR: Record<string, string[]> = {
  "/calls": ["gaurav.khandelwal@ekstepplus.org"],
  "/live-jobs": ["gaurav.khandelwal@ekstepplus.org"],
};

/** Paths whose nav link is hidden for this email (case-insensitive). */
export function hiddenNavPaths(email?: string | null): string[] {
  if (!email) return [];
  return NAV_HIDDEN_FOR[email.trim().toLowerCase()] ?? [];
}

/** True when this email must not see a link to this path. */
export function navLinkHidden(email: string | null | undefined, to: string): boolean {
  return hiddenNavPaths(email).includes(to);
}

function tabAllowed(role: Role | undefined, to: string, email?: string | null): boolean {
  if (to === "/launch" && !(role && LAUNCH_ROLES.has(role))) return false;
  return canAccess(role, to, email);
}

/** Pilot groups with tabs the role cannot open removed; a group links to its first open tab. */
function pilotGroups(role: Role | undefined, email?: string | null): NavItem[] {
  return PILOT_GROUPS.flatMap((g) => {
    if (!g.tabs) return tabAllowed(role, g.to, email) ? [g] : [];
    const tabs = g.tabs.filter((t) => tabAllowed(role, t.to, email));
    if (!tabs.length) return [];
    return [{ ...g, to: tabs.some((t) => t.to === g.to) ? g.to : tabs[0].to, tabs }];
  });
}

/** Navigation for a role. Same list on desktop and mobile. */
export function navFor(role: Role | undefined, email?: string | null): NavSection[] {
  if (isBlueDotsV2Pilot(email)) {
    const items = pilotGroups(role, email);
    return items.length ? [{ label: "", items }] : [];
  }
  const hidden = hiddenNavPaths(email);
  return SECTIONS.map((s) => ({
    ...s,
    items: s.items.filter((i) => {
      if (hidden.includes(i.to)) return false;
      const only = NAV_ONLY_FOR[i.to];
      if (only && !(email && only.includes(email.trim().toLowerCase()))) return false;
      if (role === "voicera" && !VOICERA_ITEMS.has(i.to)) return false;
      if (i.to === "/launch" && !(role && LAUNCH_ROLES.has(role))) return false;
      return canAccess(role, i.to, email);
    }),
  })).filter((s) => s.items.length > 0);
}

export function isActive(pathname: string, to: string) {
  return to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(to + "/");
}

/** True when the path is this item, one of its tabs, or one of its extra prefixes. */
export function itemActive(pathname: string, item: NavItem): boolean {
  return [item.to, ...(item.tabs ?? []).map((t) => t.to), ...(item.match ?? [])].some((to) => isActive(pathname, to));
}

/** The pilot group a path belongs to; null for other logins and for paths in no group. */
export function groupFor(pathname: string, role: Role | undefined, email?: string | null): NavItem | null {
  if (!isBlueDotsV2Pilot(email)) return null;
  return pilotGroups(role, email).find((g) => itemActive(pathname, g)) ?? null;
}

/** Title for the current page, from the nav entry it lives under. */
export function titleFor(pathname: string, email?: string | null): string {
  if (isBlueDotsV2Pilot(email)) {
    const g = PILOT_GROUPS.find((x) => itemActive(pathname, x));
    if (g) {
      const tab = (g.tabs ?? []).filter((t) => isActive(pathname, t.to)).sort((a, b) => b.to.length - a.to.length)[0];
      return tab && tab.to !== g.to ? tab.label : g.label;
    }
  }
  const hit = SECTIONS.flatMap((s) => s.items)
    .filter((i) => isActive(pathname, i.to))
    .sort((a, b) => b.to.length - a.to.length)[0];
  if (hit) return hit.label;
  return pathname.startsWith("/atlas") ? "ATLAS" : "Blue Dots";
}
