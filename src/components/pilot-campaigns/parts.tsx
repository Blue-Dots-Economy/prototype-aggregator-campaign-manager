import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { STAGE_LABEL, type Stage } from "@/lib/pilot-campaigns";

const STAGE_CLASS: Record<Stage, string> = {
  planned: "bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30",
  scheduled: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
  running: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  finished: "bg-brand-soft text-brand border-brand/30",
  declined: "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30",
};

export function StageBadge({ stage, className }: { stage: Stage; className?: string }) {
  return <Badge variant="outline" className={cn("whitespace-nowrap", STAGE_CLASS[stage], className)}>{STAGE_LABEL[stage]}</Badge>;
}

/** A titled band of the page with an anchor for the pill nav. */
export function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 space-y-3">
      <div>
        <h2 id={`${id}-title`} className="text-base font-semibold text-foreground">{title}</h2>
        {description ? <p className="text-xs text-muted-foreground mt-0.5">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}
