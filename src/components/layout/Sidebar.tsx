import { Link, useRouterState } from "@tanstack/react-router";
import { Radar } from "lucide-react";
import { useAuth } from "@/auth/context";
import { canAccessAtlas } from "@/auth/permissions";
import { cn } from "@/lib/utils";
import { BlueDotsMark } from "./BlueDotsMark";
import { NavList } from "./NavList";
import { navLinkHidden } from "./nav";

export function Sidebar() {
  const { session } = useAuth();
  const role = session?.role;
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <aside className="hidden w-60 shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:flex md:h-screen md:flex-col">
      <div className="px-4 pb-3 pt-4">
        <BlueDotsMark />
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-3">
        <NavList />
      </nav>

      {canAccessAtlas(role, session?.email) && !navLinkHidden(session?.email, "/atlas") && (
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

    </aside>
  );
}
