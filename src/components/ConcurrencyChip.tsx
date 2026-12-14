import { Gauge } from "lucide-react";
import { useRouterState } from "@tanstack/react-router";
import { useConcurrencyUsage } from "@/hooks/useConcurrencyUsage";
import { cn } from "@/lib/utils";
import { termOf } from "@/lib/glossary";
import { TermInfo } from "@/components/explain/TermInfo";

const TERM = termOf("concurrency");

export function ConcurrencyChip({ explain = false }: { explain?: boolean } = {}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { data, isLoading, isError, error } = useConcurrencyUsage({ enabled: pathname !== "/launch" });
  const cap = data?.cap ?? 20;
  const used = data?.used ?? 0;
  const available = data?.available ?? null;
  const unknown = isLoading || isError || !data || available === null || data.partial === true || Boolean(data.error);
  const pct = unknown ? 0 : Math.min(100, Math.round((used / cap) * 100));

  const tone =
    unknown || available === 0
      ? "border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-400"
      : available !== null && available <= 5
        ? "border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300"
        : "border-brand/20 bg-brand-soft text-brand";
  const barTone =
    unknown || available === 0 ? "bg-red-500" : available !== null && available <= 5 ? "bg-amber-500" : "bg-brand";

  const title = isError
    ? `Concurrency check failed: ${error instanceof Error ? error.message : "Unable to load current usage"}`
    : data?.error
      ? `Concurrency check failed: ${data.error}`
      : data?.batches.length
        ? `Active batches:\n${data.batches.map((b) => `· ${b.program.toUpperCase()} ${b.batchName} (${b.concurrency})`).join("\n")}`
        : "No batches currently consuming concurrency";

  const explanation = explain
    ? `${used} = configured slots allocated to active or waiting batches: the sum of the concurrency setting of every Raya batch whose status is running, scheduled, queued, pending, processing, started or live, across all agents and both programs (KKB + DKB). Scheduled batches count before they dial. It does not create or filter Overview call rows.\n${cap} = the account-wide cap, shared by every agent. Default 20, changeable in Settings on this browser.\nRed means used ≥ cap: new batches will wait until slots free up. Red also means the check failed or was partial; the chip then shows "? / ${cap}".\n\n${title}`
    : title;

  return (
    <div className="inline-flex items-center gap-1">
      <div
        title={explanation}
        className={cn(
          "inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium",
          tone,
        )}
      >
        <Gauge className="h-3.5 w-3.5" />
        <span className="whitespace-nowrap">
          Concurrency {isLoading ? "…" : unknown ? `? / ${cap}` : `${used} / ${cap}`}
        </span>
        <span className="hidden sm:block h-1.5 w-14 rounded-full bg-foreground/10 overflow-hidden">
          <span className={cn("block h-full transition-all", barTone)} style={{ width: `${pct}%` }} />
        </span>
      </div>
      {TERM && <TermInfo term={TERM} />}
    </div>
  );
}
