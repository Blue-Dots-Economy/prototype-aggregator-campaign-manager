import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  CalendarDays,
  LayoutDashboard,
  Megaphone,
  Rocket,
  Settings,
  Briefcase,
  Headphones,
  Users,
  UserCog,
  ChevronDown,
  ChevronRight,
  Radar,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useProgram } from "@/programs/context";
import { useAuth } from "@/auth/context";
import { canAccess, canAccessAtlas, isResultsPilot } from "@/auth/permissions";
import { listConnections } from "@/lib/connections.functions";
import { cn } from "@/lib/utils";

type NavItem = {
  to: string;
  label: string;
  sub?: string;
  icon: LucideIcon;
  children?: Omit<NavItem, "sub" | "children">[];
};

const GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "",
    items: [
      { to: "/user-level-analysis", label: "People & Jobs", icon: Users },
      {
        to: "/",
        label: "Campaign Overview",
        icon: LayoutDashboard,
        children: [
          { to: "/campaigns", label: "Campaign Level Analysis", icon: Megaphone },
          { to: "/review", label: "Transcripts & Call Review", icon: Headphones },
        ],
      },
      { to: "/launch", label: "Launch A Campaign", icon: Rocket },
      { to: "/ecosystem-view", label: "Ecosystem View", icon: Briefcase, sub: "Coming soon" },
      { to: "/users", label: "Users", icon: UserCog },
    ],
  },
];

// Pilot-only link, shown to the Results pilot login (auth/permissions).
const PILOT_LINKS = [
  { to: "/results", label: "Results", icon: BarChart3 },
  { to: "/results/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/results/campaigns", label: "Campaigns", icon: Megaphone },
];

const SETTINGS = { to: "/settings", label: "Settings", icon: Settings } as const;

function NavLink({
  item,
  collapsed,
  onToggle,
}: {
  item: NavItem;
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // "/" and "/results" match exactly: other pages sit under them.
  const active = item.to === "/" || item.to === "/results" ? pathname === item.to : pathname.startsWith(item.to);
  const hasChildren = (item.children?.length ?? 0) > 0;
  const groupActive =
    hasChildren &&
    item.children!.some((c) => (c.to === "/" ? pathname === "/" : pathname.startsWith(c.to)));

  return (
    <div>
      <div
        className={cn(
          "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
          active || groupActive
            ? "bg-sidebar-accent text-sidebar-foreground"
            : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
        )}
      >
        <Link
          to={item.to}
          className="flex items-center gap-3 flex-1"
          aria-current={active ? "page" : undefined}
        >
          <item.icon className="h-4 w-4 shrink-0" />
          <div className="flex flex-col">
            <span>{item.label}</span>
            {item.sub && (
              <span className="text-[11px] leading-tight opacity-70">{item.sub}</span>
            )}
          </div>
        </Link>
        {hasChildren && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? "Expand section" : "Collapse section"}
            className="p-1 rounded-md hover:bg-sidebar-accent/70 text-sidebar-foreground/70"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        )}
      </div>
      {hasChildren && !collapsed && (
        <div className="ml-4 mt-0.5 space-y-0.5 border-l border-sidebar-border pl-3">
          {item.children!.map((child) => {
            const childActive =
              child.to === "/" ? pathname === "/" : pathname.startsWith(child.to);
            const ChildIcon = child.icon;
            return (
              <Link
                key={child.to}
                to={child.to}
                aria-current={childActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
                  childActive
                    ? "bg-sidebar-accent text-sidebar-foreground"
                    : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
                )}
              >
                <ChildIcon className="h-4 w-4 shrink-0" />
                {child.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LegacySidebar() {
  const { config, programId, setProgramId } = useProgram();
  const { session } = useAuth();
  const role = session?.role;
  // The Results pilot login sees only the Results link.
  const pilotOnly = isResultsPilot(session?.email);
  const groups = (pilotOnly ? [] : GROUPS).map((g) => ({
    ...g,
    items: (role === "voicera"
      ? g.items.filter((item) => item.to === "/" || item.to === "/review")
      : g.items
    )
      .flatMap((item) => {
        // Admins manage users in Settings.
        if (item.to === "/users") return role === "samadhan" ? [item] : [];
        if (item.to !== "/launch") return [item];
        if (role === "admin") return [item];
        return [];
      })
      .map((item) => ({
        ...item,
        children: item.children?.filter((c) => canAccess(role, c.to)),
      }))
      // A parent this login cannot open (Campaign Overview for Samadhan) hands its open sub-pages up to the top level.
      .flatMap((item) =>
        canAccess(role, item.to, session?.district) ? [item] : (item.children ?? []).map((c) => ({ ...c, children: undefined })),
      ),
  })).filter((g) => g.items.length > 0);
  const showSettings = !pilotOnly && canAccess(role, SETTINGS.to);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const programLocked = pathname === "/user-level-analysis";

  // Samadhan logins open only People & Jobs and Users, so sheet status means nothing to them.
  const showSheets = role !== "samadhan";
  const listFn = useServerFn(listConnections);
  const { data: conns, isError: connsError } = useQuery({
    queryKey: ["connections", programId],
    queryFn: () => listFn({ data: { program: programId } }),
    enabled: showSheets,
  });
  const enabled = (conns ?? []).filter((c) => c.enabled);
  const allConnected = enabled.length > 0 && enabled.every((c) => c.status === "connected");

  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const group of GROUPS) {
      for (const item of group.items) {
        if (
          item.children?.some((c) =>
            c.to === "/" ? pathname === "/" : pathname.startsWith(c.to)
          )
        ) {
          initial.add(item.to);
        }
      }
    }
    return initial;
  });

  const toggle = (to: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(to)) next.delete(to);
      else next.add(to);
      return next;
    });
  };

  return (
    <aside className="hidden min-h-screen w-52 shrink-0 overflow-hidden rounded-r-2xl bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:flex md:h-screen md:flex-col">
      <div className="px-5 pt-6 pb-4">
        {pilotOnly ? (
          // The sidebar is dark in both themes, so the white-text logo.
          <img src="/brand/blue-dots-logo-dark.png" alt="Blue Dots" width={885} height={284} className="block h-auto w-36" />
        ) : (
          <div className="text-lg font-semibold tracking-tight">Dashboard</div>
        )}

        {role !== "voicera" && role !== "samadhan" && <div
          role="group"
          aria-label="Select program"
          title={programLocked ? "Program filter doesn't apply on People & Jobs" : undefined}
          className="mt-5 inline-flex rounded-lg bg-sidebar-accent p-1 w-full"
        >
          {(["kkb", "dkb"] as const).map((id) => (
            <button
              key={id}
              onClick={() => setProgramId(id)}
              disabled={programLocked}
              aria-pressed={programId === id}
              aria-label={`Show ${id.toUpperCase()} program`}
              className={cn(
                "flex-1 text-xs font-medium py-1.5 rounded-md uppercase tracking-wide transition-colors",
                programId === id
                  ? "bg-white text-sidebar"
                  : "text-sidebar-foreground/80 hover:text-sidebar-foreground",
                programLocked && "opacity-40 cursor-not-allowed pointer-events-none"
              )}
            >
              {id}
            </button>
          ))}
        </div>}
      </div>

      <nav className="flex-1 px-3 py-2 space-y-5 overflow-y-auto">
        {pilotOnly && (
          <div className="space-y-0.5">{PILOT_LINKS.map((item) => <NavLink key={item.to} item={item} />)}</div>
        )}
        {groups.map((group) => (
          <div key={group.title}>
            <div className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/60">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  item={item}
                  collapsed={!expanded.has(item.to)}
                  onToggle={() => toggle(item.to)}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      {!pilotOnly && canAccessAtlas(role, session?.email) && (
        <div className="border-t border-sidebar-border px-3 py-2">
          <Link
            to="/atlas"
            aria-current={pathname.startsWith("/atlas") ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
              pathname.startsWith("/atlas")
                ? "bg-sidebar-accent text-sidebar-foreground"
                : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
            )}
          >
            <Radar className="h-4 w-4 shrink-0" />
            <span className="font-semibold tracking-wider">ATLAS</span>
            <span className="ml-auto rounded border border-sidebar-foreground/40 px-1.5 py-0.5 text-[10px] uppercase tracking-wide opacity-80">shadow</span>
          </Link>
        </div>
      )}

      {showSettings && (
        <div className="border-t border-sidebar-border px-3 py-2">
          {(() => {
            const item = SETTINGS;
            const active = pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <Link
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
                  active
                    ? "bg-sidebar-accent text-sidebar-foreground"
                    : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })()}
        </div>
      )}

      {showSheets && <div className="mt-auto px-5 py-4 border-t border-sidebar-border text-[11px] opacity-85">
        <div>
          {connsError ? (
            <span role="alert">Could not load sheet connections</span>
          ) : enabled.length === 0 ? (
            <>
              No sheets connected{!showSettings ? null : <> · <Link to="/settings" className="underline">add one</Link></>}
            </>
          ) : (
            <>
              {enabled.length} sheet{enabled.length === 1 ? "" : "s"} ·{" "}
              <span className="inline-flex items-center gap-1">
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    allConnected ? "bg-emerald-300" : "bg-amber-300"
                  )}
                />
                {allConnected ? "connected" : "check status"}
              </span>
            </>
          )}
        </div>
      </div>}
    </aside>
  );
}
