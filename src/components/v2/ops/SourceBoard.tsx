import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { sourceState, type SourceTone, type SyncSource } from "@/lib/v2/sync-freshness";
import { cn } from "@/lib/utils";

const TONE: Record<SourceTone, { label: string; className: string }> = {
  ok: { label: "Current", className: "border-brand/20 bg-brand-soft text-brand" },
  stale: { label: "Stale", className: "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  empty: { label: "Empty", className: "border-destructive/30 bg-destructive/10 text-destructive" },
  never: { label: "Never synced", className: "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  live: { label: "Read live", className: "border-border bg-muted text-muted-foreground" },
};

const ist = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true });
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Sync Keeper status board: one row per data source, worst first. */
export function SourceBoard({ sources, loading, error, onRetry }: { sources: SyncSource[]; loading: boolean; error: boolean; onRetry: () => void }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); }, [sources]);
  if (loading || now === null) return <Skeleton className="h-72" />;
  if (error) return <div className="flex items-center gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"><AlertCircle className="h-4 w-4" />Could not read the source status.<Button size="sm" variant="outline" onClick={onRetry}>Retry</Button></div>;
  const order: SourceTone[] = ["empty", "never", "stale", "ok", "live"];
  const rows = sources.map((s) => ({ s, state: sourceState(s, now) }))
    .sort((a, b) => order.indexOf(a.state.tone) - order.indexOf(b.state.tone));
  return <section aria-labelledby="source-board" className="rounded-xl border bg-card">
    <div className="border-b px-4 py-3">
      <h2 id="source-board" className="font-semibold">Can the numbers be trusted today?</h2>
      <p className="text-xs text-muted-foreground">Stale means the newest data is older than 7 days or the last sync is older than 24 hours. Times in IST.</p>
    </div>
    <div aria-hidden className="hidden gap-x-4 border-b px-4 py-2 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,1fr)_minmax(0,2fr)]">
      <span>Source</span><span>Last update</span><span>Rows</span><span>Newest data</span><span>Status and known gaps</span>
    </div>
    <ul className="divide-y">
      {rows.map(({ s, state }) => <li key={s.key} className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,1fr)_minmax(0,2fr)] md:items-start">
        <div>
          <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{s.label}</span><Badge variant="outline" className={cn("md:hidden", TONE[state.tone].className)}>{TONE[state.tone].label}</Badge></div>
          {s.feeds && <p className="text-xs text-muted-foreground">Feeds {s.feeds}</p>}
        </div>
        <div className="text-xs"><span className="text-muted-foreground md:hidden">Last update: </span>{s.live ? "On every visit" : s.at ? `${ist.format(new Date(s.at))} IST` : "Never"}</div>
        <div className="text-xs tabular-nums"><span className="text-muted-foreground md:hidden">Rows: </span>{s.rows === null ? "-" : s.rows.toLocaleString("en-IN")}</div>
        <div className="text-xs"><span className="text-muted-foreground md:hidden">Newest data: </span>{s.latestDay ? day.format(Date.parse(s.latestDay)) : "-"}</div>
        <div className="flex items-start gap-2">
          <Badge variant="outline" className={cn("hidden shrink-0 md:inline-flex", TONE[state.tone].className)}>{TONE[state.tone].label}</Badge>
          <div className="text-xs">
            {state.gap && <p className={state.tone === "empty" ? "font-medium text-destructive" : "text-foreground"}>{state.gap}</p>}
            {s.note && <p className="text-muted-foreground">{s.note}</p>}
            {!state.gap && !s.note && <p className="text-muted-foreground">No known gap</p>}
          </div>
        </div>
      </li>)}
    </ul>
  </section>;
}
