import { nestedFunnel, rateLabel, type Step } from "@/lib/v2/bots-funnel";
import { cn } from "@/lib/utils";

const num = (n: number) => n.toLocaleString("en-IN");

/** A nested funnel: bar width is the share of the first step, the rate is against the step before. */
export function BotFunnel({ steps, compare, compareLabel }: { steps: Step[]; compare?: Step[]; compareLabel?: string }) {
  const rows = nestedFunnel(steps);
  const other = compare ? nestedFunnel(compare) : null;
  const top = rows[0]?.n ?? 0;
  return (
    <ol className="space-y-3">
      {rows.map((r, i) => {
        const o = other?.[i];
        return (
          <li key={r.label}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
              <span className="font-medium">{r.label}</span>
              {r.missing ? (
                <span className="text-xs text-muted-foreground">Not tracked: Raya does not report it yet</span>
              ) : (
                <span className="tabular-nums">
                  {num(r.n ?? 0)}
                  {r.base !== null && <span className={cn("ml-2 text-xs text-muted-foreground", r.thin && "opacity-60")}>{`${rateLabel(r.n ?? 0, r.base)} of ${rows[i - 1]?.missing ? "the step above" : rows[i - 1]?.label.toLowerCase()}`}</span>}
                </span>
              )}
            </div>
            {!r.missing && (
              <div className="mt-1 h-2 rounded-full bg-muted" aria-hidden>
                <div className={cn("h-2 rounded-full bg-brand", r.thin && "opacity-50")} style={{ width: `${top ? Math.min(1, (r.n ?? 0) / top) * 100 : 0}%` }} />
              </div>
            )}
            {r.notNested && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">More than the step above: Raya records these fields separately, so this step is not a strict subset.</p>}
            {o && !o.missing && (
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {`${compareLabel}: ${num(o.n ?? 0)}${o.base !== null ? `, ${rateLabel(o.n ?? 0, o.base)}` : ""}`}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
