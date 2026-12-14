import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BookOpen,
  Briefcase,
  CalendarClock,
  Database,
  Headphones,
  LayoutDashboard,
  Megaphone,
  PhoneCall,
  Rocket,
  Settings,
  Stethoscope,
  Users,
} from "lucide-react";
import type { Role } from "@/auth/context";
import { canAccess } from "@/auth/permissions";

export type NavItem = { to: string; label: string; icon: LucideIcon; badge?: string };
export type NavSection = { label: string; items: NavItem[] };

// Grouped by the job: overview, running campaigns, results and bot health, reach, admin.
const SECTIONS: NavSection[] = [
  {
    label: "Overview",
    items: [
      { to: "/user-level-analysis", label: "My Bluedots", icon: Users },
      { to: "/", label: "Campaign overview", icon: LayoutDashboard },
      { to: "/calls", label: "Calls overview", icon: PhoneCall },
    ],
  },
  {
    label: "Campaigns",
    items: [
      { to: "/tonight", label: "Autopilot", icon: CalendarClock },
      { to: "/campaigns", label: "Campaigns", icon: Megaphone },
      { to: "/launch", label: "Launch", icon: Rocket },
    ],
  },
  {
    label: "Results",
    items: [
      { to: "/results", label: "Results", icon: BarChart3 },
      { to: "/review", label: "Call review", icon: Headphones },
      { to: "/bot-doctor", label: "Bot doctor", icon: Stethoscope },
    ],
  },
  {
    label: "Reach",
    items: [{ to: "/ecosystem-view", label: "Ecosystem view", icon: Briefcase, badge: "Soon" }],
  },
  {
    label: "Admin",
    items: [
      { to: "/data", label: "Data & sync", icon: Database },
      { to: "/glossary", label: "Definitions", icon: BookOpen },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

// Voicera sees only the overview and call review; only admin and JFC launch directly.
const VOICERA_ITEMS = new Set(["/", "/review"]);
const LAUNCH_ROLES = new Set<Role>(["admin", "jfc"]);

// Nav links hidden for one person, keyed by lower-cased email. This changes only which
// links render — routes, roles and permissions are untouched.
export const NAV_HIDDEN_FOR: Record<string, string[]> = {
  "gaurav.khandelwal@ekstepplus.org": ["/ecosystem-view", "/atlas", "/"],
};

// Nav links shown only to these emails (lower-cased). Everyone else keeps the links they had.
export const NAV_ONLY_FOR: Record<string, string[]> = {
  "/calls": ["gaurav.khandelwal@ekstepplus.org"],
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

/** Navigation for a role. Same list on desktop and mobile. */
export function navFor(role: Role | undefined, email?: string | null): NavSection[] {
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

/** Title for the current page, from the nav entry it lives under. */
export function titleFor(pathname: string): string {
  const hit = SECTIONS.flatMap((s) => s.items)
    .filter((i) => isActive(pathname, i.to))
    .sort((a, b) => b.to.length - a.to.length)[0];
  if (hit) return hit.label;
  return pathname.startsWith("/atlas") ? "ATLAS" : "Blue Dots";
}
