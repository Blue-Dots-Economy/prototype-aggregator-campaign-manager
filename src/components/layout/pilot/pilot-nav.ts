// Pilot navigation, laid out like bluedotsdashboard: grouped by the job (planning, results, bot health, reach).
import type { LucideIcon } from "lucide-react";
import { CalendarDays, LayoutDashboard, Map as MapIcon, Megaphone, Phone, QrCode, Stethoscope, UserCog, Users } from "lucide-react";

export type PilotNavItem = { to: string; label: string; icon: LucideIcon };
export type PilotNavSection = { label: string; items: PilotNavItem[] };

export const PILOT_SECTIONS: PilotNavSection[] = [
  {
    label: "Campaigns",
    items: [
      { to: "/results/calendar", label: "Calendar", icon: CalendarDays },
      { to: "/results/campaigns", label: "Campaigns", icon: Megaphone },
    ],
  },
  {
    label: "Results",
    items: [
      { to: "/results", label: "Results", icon: LayoutDashboard },
      { to: "/results/calls", label: "Calls", icon: Phone },
    ],
  },
  { label: "Bots", items: [{ to: "/results/bot-doctor", label: "Bot doctor", icon: Stethoscope }] },
  {
    label: "Reach",
    items: [
      { to: "/user-level-analysis", label: "People & Jobs", icon: Users },
      { to: "/results/market-map", label: "Market map", icon: MapIcon },
      { to: "/results/qr-attribution", label: "QR attribution", icon: QrCode },
    ],
  },
  { label: "Logins", items: [{ to: "/results/users", label: "Users", icon: UserCog }] },
];

// "/results" is the parent of every pilot page, so it matches exactly.
export function isPilotActive(pathname: string, to: string) {
  return to === "/results" ? pathname === "/results" || pathname === "/results/" : pathname === to || pathname.startsWith(to + "/");
}

/** Title for the current page, from the nav entry it lives under. */
export function pilotTitleFor(pathname: string): string {
  const hit = PILOT_SECTIONS.flatMap((s) => s.items)
    .filter((i) => isPilotActive(pathname, i.to))
    .sort((a, b) => b.to.length - a.to.length)[0];
  return hit?.label ?? "Blue Dots";
}

