import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useAuth } from "@/auth/context";
import { useProgram } from "@/programs/context";
import { useReviewCall } from "@/programs/useProgramAggregates";
import { CallReviewPanel } from "./CallReviewPanel";

/** Pilot view of one call opened by link: the same keyboard review screen as the queue. */
export function CallPagePilot({ callId }: { callId: string }) {
  const navigate = useNavigate();
  const { programId } = useProgram();
  const { session } = useAuth();
  const voicera = session?.role === "voicera";
  const dataset = voicera ? "kkb" : programId;
  const call = useReviewCall(dataset, callId);
  const back = (
    <Link to="/review" search={{ prefill: undefined }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="h-4 w-4" /> Call Checker queue
    </Link>
  );
  if (call.isLoading) return <p className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading call" /></p>;
  if (call.isError) return <div className="space-y-3">{back}<p role="alert" className="text-sm text-destructive">The call could not load: {call.error.message}</p></div>;
  if (!call.data) return <div className="space-y-3">{back}<p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">No call {callId} in the {dataset.toUpperCase()} program sheet.</p></div>;
  const c = call.data;
  return (
    <div className="space-y-4">
      {back}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-xl font-semibold">{c.call_id || c.job_id}</h1>
        <p className="text-xs text-muted-foreground">
          {[c.city_campaign, c.language, c.campaign_type, c.campaign_day, c.call_outcome, c.call_datetime_ist && (/IST\s*$/i.test(c.call_datetime_ist) ? c.call_datetime_ist : `${c.call_datetime_ist} IST`)].filter(Boolean).join(" · ")}
        </p>
      </div>
      <CallReviewPanel
        call={c}
        dataset={dataset}
        reviewerEmail={(session?.email || "").toLowerCase()}
        readOnly={session?.role === "jfc_readonly" || voicera}
        onDone={() => navigate({ to: "/review", search: { prefill: undefined } })}
      />
    </div>
  );
}
