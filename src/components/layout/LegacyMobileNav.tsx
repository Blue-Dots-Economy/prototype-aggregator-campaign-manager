import { useState } from "react";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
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
  Menu,
  LogOut,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useProgram } from "@/programs/context";
import { useAuth } from "@/auth/context";
import { canAccess, isResultsPilot } from "@/auth/permissions";
import { cn } from "@/lib/utils";
import { BlueDotsMark } from "./BlueDotsMark";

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
  onNavigate,
}: {
  item: NavItem;
  collapsed?: boolean;
  onToggle?: () => void;
  onNavigate?: () => void;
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
          "flex min-h-11 items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
          active || groupActive
            ? "bg-accent text-accent-foreground"
            : "text-foreground/85 hover:bg-accent/70"
        )}
      >
        <Link
          to={item.to}
          onClick={onNavigate}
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
            className="flex size-11 items-center justify-center rounded-md hover:bg-accent/70 text-accent-foreground/70"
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
        <div className="ml-4 mt-0.5 space-y-0.5 border-l border-border pl-3">
          {item.children!.map((child) => {
            const childActive =
              child.to === "/" ? pathname === "/" : pathname.startsWith(child.to);
            const ChildIcon = child.icon;
            return (
              <Link
                key={child.to}
                to={child.to}
                onClick={onNavigate}
                aria-current={childActive ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
                  childActive
                    ? "bg-accent text-accent-foreground"
                    : "text-foreground/85 hover:bg-accent/70"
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

export function LegacyMobileNav() {
  const [open, setOpen] = useState(false);
  const { programId, setProgramId } = useProgram();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const { logout, session } = useAuth();
  const role = session?.role;
  const sourceGroups = role === "ecosystem"
    ? [{ title: "", items: [GROUPS[0].items[3], GROUPS[0].items[0], { to: "/", label: "Campaign Overview", icon: LayoutDashboard }] as NavItem[] }]
    : GROUPS;
  // The Results pilot login sees only the Results link.
  const pilotOnly = isResultsPilot(session?.email);
  const groups = (pilotOnly ? [] : sourceGroups).map((g) => ({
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
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open menu" className="size-11 md:hidden">
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 p-0 flex flex-col">
        <SheetHeader className="px-5 pt-5 pb-3">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          {pilotOnly ? <BlueDotsMark caption={false} className="w-36 items-start" /> : null}
        </SheetHeader>

        <div className="px-5 pb-4">
          {role !== "voicera" && role !== "samadhan" && <div
            role="group"
            aria-label="Select program"
            className="inline-flex rounded-lg bg-muted p-1 w-full"
          >
            {(["kkb", "dkb"] as const).map((id) => (
              <button
                key={id}
                onClick={() => setProgramId(id)}
                // Same lock as the desktop sidebar: My Bluedots is not split by program.
                disabled={pathname === "/user-level-analysis"}
                aria-pressed={programId === id}
                aria-label={`Show ${id.toUpperCase()} program`}
                className={cn(
                  "flex-1 min-h-11 text-xs font-medium py-1.5 rounded-md uppercase tracking-wide transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                  programId === id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {id}
              </button>
            ))}
          </div>}
        </div>

        <nav className="flex-1 px-3 py-1 space-y-5 overflow-y-auto">
          {pilotOnly && (
            <div className="space-y-0.5">{PILOT_LINKS.map((item) => <NavLink key={item.to} item={item} onNavigate={() => setOpen(false)} />)}</div>
          )}
          {groups.map((group) => (
            <div key={group.title}>
              <div className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {group.title}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    item={item}
                    collapsed={!expanded.has(item.to)}
                    onToggle={() => toggle(item.to)}
                    onNavigate={() => setOpen(false)}
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>

        {!pilotOnly && canAccess(role, SETTINGS.to) && (
          <div className="border-t px-3 py-2">
            {(() => {
              const item = SETTINGS;
              const active = pathname.startsWith(item.to);
              const Icon = item.icon;
              return (
                <Link
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "flex min-h-11 items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
                    active
                      ? "bg-accent text-accent-foreground"
                      : "text-foreground/85 hover:bg-accent/70"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </Link>
              );
            })()}
          </div>
        )}

        <div className="mt-auto border-t px-5 py-4">
          <button
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate({ to: "/login" });
            }}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
