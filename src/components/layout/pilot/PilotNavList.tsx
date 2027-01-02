import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { isPilotActive, PILOT_SECTIONS, type PilotNavItem } from "./pilot-nav";

function NavRow({ item, onNavigate }: { item: PilotNavItem; onNavigate?: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const active = isPilotActive(pathname, item.to);
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-2.5 rounded-md px-3 min-h-11 py-2 lg:min-h-0 lg:py-1.5 text-sm font-medium transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      )}
    >
      <Icon
        className={cn("h-4 w-4 shrink-0", active ? "text-sidebar-primary" : "text-muted-foreground group-hover:text-sidebar-primary")}
        aria-hidden
      />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

export function PilotNavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      {PILOT_SECTIONS.map((s) => (
        <div key={s.label}>
          <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">{s.label}</p>
          <div className="space-y-0.5">
            {s.items.map((i) => <NavRow key={i.to} item={i} onNavigate={onNavigate} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

