import { Link, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/auth/context";
import { ConcurrencyChip } from "@/components/ConcurrencyChip";
import { cn } from "@/lib/utils";
import { groupFor, isActive } from "./nav";

/** Pilot only: the current sidebar group's related pages, as links. Each page keeps its own URL. */
export function SectionTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { session } = useAuth();
  const group = groupFor(pathname, session?.role, session?.email);
  const tabs = group?.tabs ?? [];
  if (!group || tabs.length < 2) return null;
  // Longest matching tab wins, so /bots/x marks "Bots" and /review marks "Call Checker".
  const current = tabs.filter((t) => isActive(pathname, t.to)).sort((a, b) => b.to.length - a.to.length)[0]?.to;

  return (
    <div className="mb-4 flex items-center gap-3">
      <nav aria-label={`${group.label} pages`} className="min-w-0 overflow-x-auto">
        <div className="inline-flex h-9 items-center rounded-lg bg-muted p-1 text-muted-foreground">
          {tabs.map((t) => (
            <Link
              key={t.to}
              to={t.to}
              aria-current={t.to === current ? "page" : undefined}
              className={cn(
                "inline-flex items-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                t.to === current ? "bg-background text-foreground shadow" : "hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          ))}
        </div>
      </nav>
      {group.to === "/campaigns" && (
        <div className="ml-auto hidden shrink-0 sm:block">
          <ConcurrencyChip explain />
        </div>
      )}
    </div>
  );
}
