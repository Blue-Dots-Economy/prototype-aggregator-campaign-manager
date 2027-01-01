// One call's transcript in a side sheet, for pilot pages (Calls, Bot Doctor) that cannot open /review.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AudioPlayer } from "@/components/review/AudioPlayer";
import { fetchCallDetail } from "@/lib/review.functions";
import { normaliseTranscript } from "@/lib/transcript";
import { cn } from "@/lib/utils";

export function CallDrawer({ program, callId, label, cityCampaign, open, onOpenChange }: { program: "kkb" | "dkb"; callId: string | null; /** Campaign and date, shown as the title. */ label?: string; cityCampaign?: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const detailFn = useServerFn(fetchCallDetail);
  const q = useQuery({
    queryKey: ["call-detail", program, callId, cityCampaign ?? null],
    queryFn: () => detailFn({ data: { dataset: program, callId: callId!, cityCampaign } }),
    enabled: open && !!callId,
    staleTime: 10 * 60_000,
  });
  const turns = useMemo(() => normaliseTranscript(q.data?.call_transcript), [q.data]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="font-display text-brand-navy">{label ?? "Call"}</SheetTitle>
          <SheetDescription>
            {program.toUpperCase()} · transcript from the campaign data. Phone numbers are masked.
                      </SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-4 px-4 pb-6">
          {q.isPending ? <Skeleton className="h-64" /> : q.isError ? (
            <div role="alert" className="flex items-center justify-between gap-3 text-sm text-destructive"><span title={(q.error as Error).message}>The transcript could not load.</span><Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => void q.refetch()}>Try again</Button></div>
          ) : (
            <>
              {q.data?.call_recording_url ? <AudioPlayer src={q.data.call_recording_url} /> : null}
              {q.data?.final_summary ? (
                <div className="rounded-lg border bg-muted/40 p-3 text-sm"><p className="mb-1 text-xs font-medium text-muted-foreground">Summary</p>{q.data.final_summary}</div>
              ) : null}
              {turns.length === 0 ? <p className="text-sm text-muted-foreground">No transcript stored for this call.</p> : (
                <ol className="space-y-2">
                  {turns.map((t, i) => {
                    // Same rule as the review page: "Speaker 1" / "1" is the bot in some transcripts.
                    const bot = /bot|assistant|speaker 1/i.test(t.speaker) || t.speaker.trim() === "1";
                    return (
                      <li key={i} className={cn("max-w-[85%] rounded-lg px-3 py-2 text-sm", bot ? "bg-accent text-accent-foreground" : "ml-auto bg-muted")}>
                        <p className="mb-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{bot ? "Bot" : "Person"}{t.no_audio ? " · no audio" : ""}</p>
                        {t.content}
                      </li>
                    );
                  })}
                </ol>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

