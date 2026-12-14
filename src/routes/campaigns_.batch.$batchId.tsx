import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft } from "lucide-react";
import { BatchDeepDive, DeepDiveLoading } from "@/components/campaigns/BatchDeepDive";
import { ErrorState } from "@/components/EmptyState";
import { Panel } from "@/components/Panel";
import { Badge } from "@/components/ui/badge";
import { getBatchDeep } from "@/lib/campaign-batches.functions";
import { stageOfRaya } from "@/lib/campaign-deep";
import { useProgram } from "@/programs/context";

export const Route = createFileRoute("/campaigns_/batch/$batchId")({
  head: () => ({ meta: [
    { title: "Batch results | Blue Dots Dashboard" },
    { name: "description", content: "Synced Raya people, call endings, retries and timing for one campaign batch." },
    { property: "og:title", content: "Batch results | Blue Dots Dashboard" },
    { property: "og:description", content: "Synced Raya people, call endings, retries and timing for one campaign batch." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: BatchResultsPage,
});

const stageLabels = { failed: "Failed", stopped: "Stopped", created: "In Raya, not started", finished: "Finished", running: "Running", unknown: "Unknown" } as const;
function scheduleText(schedule: { days?: number[]; start_time?: string; end_time?: string; timezone?: string } | null) {
  if (!schedule) return "—";
  const names = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const days = (schedule.days ?? []).map((day) => names[day] ?? String(day)).join(", ");
  return `${days || "—"} · ${schedule.start_time ?? "?"}–${schedule.end_time ?? "?"} ${schedule.timezone ?? ""}`;
}
function BatchResultsPage() {
  const { batchId } = Route.useParams();
  const { config } = useProgram();
  const fetchDeep = useServerFn(getBatchDeep);
  const query = useQuery({ queryKey: ["raya-batch-deep", config.id, batchId], queryFn: () => fetchDeep({ data: { program: config.id, batchId } }), staleTime: 5 * 60_000 });
  if (query.isLoading) return <DeepDiveLoading />;
  if (query.isError) return <ErrorState title="Batch results could not load" message="The synced Raya results are unavailable." onRetry={() => void query.refetch()} />;
  if (!query.data) return <Panel title="Batch results"><div className="py-10 text-center"><p className="text-sm text-muted-foreground">Batch not found or outside your access</p><Link to="/campaigns" className="mt-4 inline-flex text-sm text-brand underline">Back to campaigns</Link></div></Panel>;
  const { batch, deep, peers } = query.data;
  const stage = stageOfRaya(batch.status);
  return <div className="space-y-6">
    <header className="space-y-4">
      <Link to="/campaigns" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> All campaigns</Link>
      <div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight">{batch.name || batch.batch_id}</h1><Badge variant={stage === "failed" ? "destructive" : "outline"}>{stageLabels[stage]}</Badge></div><p className="mt-1 text-sm text-muted-foreground">{batch.agent_name} · {batch.batch_id}</p></div><div className="text-right text-xs text-muted-foreground"><p>{batch.total_contacts ?? 0} contacts</p><p className="mt-1">Synced {new Date(batch.synced_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p></div></div>
      <p className="text-xs text-muted-foreground">Calling window: {scheduleText(batch.schedule)}</p>
    </header>
    {deep.kpis.calls === 0 ? <Panel><p className="py-10 text-center text-sm text-muted-foreground">No calls yet: calls appear after the next sync</p></Panel> : <BatchDeepDive deep={deep} peers={peers} currentBatchId={batchId} />}
  </div>;
}
