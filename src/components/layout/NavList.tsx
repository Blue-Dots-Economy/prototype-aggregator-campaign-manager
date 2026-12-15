import { Link, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/auth/context";
import { cn } from "@/lib/utils";
import { itemActive, navFor, type NavItem } from "./nav";

function NavRow({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const active = itemActive(pathname, item);
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-2.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-sidebar-foreground/85 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      <span className="truncate">{item.label}</span>
      {item.badge && (
        <span className="ml-auto rounded border border-sidebar-border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide opacity-70">
          {item.badge}
        </span>
      )}
    </Link>
  );
}

export function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { session } = useAuth();
  const role = session?.role;
  const email = session?.email;
  return (
    <div className="flex flex-col gap-4">
      {navFor(role, email).map((s) => (
        <div key={s.label}>
          <p className="px-3 pb-1 text-xs font-medium text-sidebar-foreground/60">{s.label}</p>
          <div className="space-y-0.5">
            {s.items.map((i) => (
              <NavRow key={i.to} item={i} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
