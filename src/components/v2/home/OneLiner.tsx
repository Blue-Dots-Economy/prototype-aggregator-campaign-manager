import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/** One row of the Home brief: a name, one line of numbers, a link to its page. */
export function OneLiner({ to, params, search, name, tag, children }: { to: string; params: Record<string, string>; search?: Record<string, string>; name: string; tag?: string; children: ReactNode }) {
  return (
    <li>
      <Link to={to as never} params={params as never} search={search as never} className="group flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50 focus-visible:bg-muted/50">
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {name}
            {tag && <span className="ml-2 text-xs font-normal text-muted-foreground">{tag}</span>}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">{children}</p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </li>
  );
}
