import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { Need } from "@/lib/v2/home-needs";
import { cn } from "@/lib/utils";

const tone = (rank: number) => (rank < 2 ? "bg-red-600" : rank < 3 ? "bg-amber-500" : rank < 4 ? "bg-amber-300" : "bg-muted-foreground/40");

/** The ranked "Needs you" list: most urgent first, one action each. */
export function NeedsList({ needs }: { needs: Need[] }) {
  if (!needs.length) return <p className="text-sm text-muted-foreground">Nothing needs you: syncs are fresh, no batch is stuck and no Bot Doctor issue is open.</p>;
  return (
    <ol className="divide-y rounded-xl border bg-card">
      {needs.map((n, i) => (
        <li key={n.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 gap-3">
            <span className="mt-0.5 w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{i + 1}</span>
            <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", tone(n.rank))} aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-medium">{n.title}</p>
              <p className="truncate text-xs text-muted-foreground">{n.detail}</p>
            </div>
          </div>
          <Link to={n.to as never} search={n.search as never} className="inline-flex shrink-0 items-center gap-1 self-start rounded-md px-2 py-1 text-sm text-brand hover:underline sm:self-center">
            {n.action} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </li>
      ))}
    </ol>
  );
}
