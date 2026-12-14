import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { formatDistanceToNowStrict } from "date-fns";
import type { LucideIcon } from "lucide-react";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Clock3,
  Database,
  History,
  Layers3,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Sheet,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/auth/context";
import { ErrorState } from "@/components/EmptyState";
import { Panel } from "@/components/Panel";
import { PageHeader } from "@/components/explain/PageHeader";
import { TermLabel } from "@/components/explain/TermLabel";
import { termOf } from "@/lib/glossary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  fetchRayaSyncDashboard,
  runRayaBackfill,
  runRayaSyncNow,
  type RayaRunDto,
  type RayaSyncDashboardDto,
  type RayaSyncResult,
} from "@/lib/raya-sync.functions";
import { cn } from "@/lib/utils";
import { SourceBoard } from "@/components/v2/ops/SourceBoard";
import { useSyncFreshness } from "@/components/v2/ops/useSyncFreshness";

export const Route = createFileRoute("/data")({
  head: () => ({ meta: [
    { title: "Sync Keeper | Blue Dots Dashboard" },
    { name: "description", content: "Raya call coverage, sync health and Sheets freshness for Blue Dots administrators." },
    { property: "og:title", content: "Sync Keeper | Blue Dots Dashboard" },
    { property: "og:description", content: "Raya call coverage, sync health and Sheets freshness for Blue Dots administrators." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: DataSyncPage,
});

function formatIst(value: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "-";
  return `${date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })} IST`;
}

function relativeTime(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "-";
  return formatDistanceToNowStrict(date, { addSuffix: true });
}

function statusClass(status: string): string {
  if (status === "ok") return "border-brand/20 bg-brand-soft text-brand";
  if (status === "failed") return "border-destructive/20 bg-destructive/10 text-destructive";
  if (status === "partial" || status === "running") return "border-border bg-accent text-accent-foreground";
  return "border-border bg-muted text-muted-foreground";
}

function StatusBadge({ status }: { status: string }) {
  return <Badge variant="outline" className={cn("capitalize", statusClass(status))}>{status}</Badge>;
}

function MetricCard({ icon: Icon, label, value, detail, term }: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
  /** Glossary id: adds the (i) definition and the meaning line. */
  term?: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-muted-foreground">{term ? <TermLabel id={term}>{label}</TermLabel> : label}</p>
        <Icon className="h-4 w-4 shrink-0 text-brand" />
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      {term && <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{termOf(term)?.meaning}</p>}
    </div>
  );
}

function DataSyncLoading() {
  return (
    <div className="space-y-6" aria-label="Loading data and sync health">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-7">
        {Array.from({ length: 7 }, (_, index) => <Skeleton key={index} className="h-32" />)}
      </div>
      <Skeleton className="h-72" />
      <div className="grid gap-6 xl:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
    </div>
  );
}

function runDuration(run: RayaRunDto): string {
  if (!run.finished_at) return "In progress";
  const ms = new Date(run.finished_at).getTime() - new Date(run.started_at).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "-";
  return ms < 1_000 ? `${ms} ms` : `${(ms / 1_000).toFixed(1)} s`;
}

function EmptyRow({ colSpan, children }: { colSpan: number; children: string }) {
  return <TableRow><TableCell colSpan={colSpan} className="py-10 text-center text-sm text-muted-foreground">{children}</TableCell></TableRow>;
}

function DataSyncPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const dashboardFn = useServerFn(fetchRayaSyncDashboard);
  const syncNowFn = useServerFn(runRayaSyncNow);
  const backfillFn = useServerFn(runRayaBackfill);
  const dashboard = useQuery({
    queryKey: ["raya-sync-dashboard"],
    queryFn: () => dashboardFn(),
    enabled: isAdmin,
    retry: 1,
  });
  const freshness = useSyncFreshness();

  const reportResult = (result: RayaSyncResult, label: string) => {
    if (result.status === "ok") toast.success(`${label} complete`, { description: `${result.calls} calls and ${result.batches} batches processed.` });
    else if (result.status === "partial") toast.warning(`${label} partially complete`, { description: "Progress was saved. The next run will resume." });
    else if (result.status === "skipped") toast.info(`${label} skipped`, { description: result.error ?? "Another run is active." });
    else toast.error(`${label} failed`, { description: result.error ?? "See sync history for details." });
    void queryClient.invalidateQueries({ queryKey: ["raya-sync-dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["sync-sources"] });
  };
  const syncNow = useMutation({
    mutationFn: () => syncNowFn(),
    onSuccess: (result) => reportResult(result, "Sync"),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Sync failed"),
  });
  const backfill = useMutation({
    mutationFn: () => backfillFn(),
    onSuccess: (result) => reportResult(result, "Backfill"),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Backfill failed"),
  });

  if (!isAdmin) return null;
  if (dashboard.isLoading) return <DataSyncLoading />;
  if (dashboard.isError) {
    return <div className="space-y-6">
      <SourceBoard sources={freshness.sources} loading={freshness.query.isPending} error={freshness.query.isError} onRetry={() => void freshness.query.refetch()} />
      <ErrorState title="Raya sync health could not load" message="The sync health read failed. No sync was started." onRetry={() => void dashboard.refetch()} />
    </div>;
  }
  const data = dashboard.data as RayaSyncDashboardDto;
  const busy = data.runActive || syncNow.isPending || backfill.isPending;
  const latest = data.latestRun;

  return (
    <div className="space-y-6">
      <PageHeader title="Sync Keeper" purpose="How fresh every data source is, and whether today's numbers can be trusted." sources={["raya", "snapshot"]} actions={<>
          <Button variant="outline" onClick={() => {
            if (window.confirm("Backfill all Raya history? You can repeat it until every agent catches up.")) backfill.mutate();
          }} disabled={busy}>
            <History className="h-4 w-4" />
            {backfill.isPending ? "Backfilling…" : "Backfill all history"}
          </Button>
          <Button onClick={() => syncNow.mutate()} disabled={busy}>
            <RefreshCw className={cn("h-4 w-4", syncNow.isPending && "animate-spin")} />
            {syncNow.isPending ? "Syncing…" : "Sync now"}
          </Button>
      </>} />

      <SourceBoard sources={freshness.sources} loading={freshness.query.isPending} error={freshness.query.isError} onRetry={() => void freshness.query.refetch()} />

      <h2 className="pt-2 text-base font-semibold">Raya copy in detail</h2>

      {latest?.error && (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div><p className="font-medium text-foreground">Latest run: {latest.status}</p><p className="mt-0.5 text-muted-foreground">{latest.error}</p></div>
        </div>
      )}

      <section aria-label="Raya sync summary" className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-7">
        <MetricCard icon={CheckCircle2} label="Last successful sync" value={relativeTime(data.lastSuccess)} detail={data.lastSuccess ? `Run started ${formatIst(data.lastSuccess)}` : "No successful sync yet"} term="data-last-sync" />
        <MetricCard icon={Clock3} label="Latest run" value={latest?.status ?? "None"} detail={latest ? `${latest.trigger} · ${formatIst(latest.started_at)}` : "No runs recorded"} />
        <MetricCard icon={PhoneCall} label="Calls stored" value={data.callsTotal.toLocaleString("en-IN")} detail="Typed Raya call rows" term="data-calls-stored" />
        <MetricCard icon={RotateCcw} label="Calls · last 24 h" value={data.calls24h.toLocaleString("en-IN")} detail="Rolling 24 hours by call start" term="data-calls-24h" />
        <MetricCard icon={AlertCircle} label="Missing call details" value={data.callsMissingDetails.toLocaleString("en-IN")} detail="Connected calls awaiting details" term="data-missing-details" />
        <MetricCard icon={Layers3} label="Batches stored" value={data.batchesTotal.toLocaleString("en-IN")} detail="Raya calling batches" term="data-batches" />
        <MetricCard icon={Bot} label="Agents tracked" value={data.agentsTracked.toLocaleString("en-IN")} detail="All registered bots, retired included" term="data-agents" />
      </section>

      <Panel title="Agent coverage" description="Raya totals compared with typed calls stored locally. Watermarks advance only after complete passes.">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Agent</TableHead><TableHead>Program</TableHead><TableHead className="text-right"><TermLabel id="data-raya-total" /></TableHead>
            <TableHead className="text-right">Stored</TableHead><TableHead className="text-right"><TermLabel id="data-gap" /></TableHead>
            <TableHead>Last call at</TableHead><TableHead>Last synced</TableHead><TableHead className="text-right">Resume offset</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {!data.agents.length ? <EmptyRow colSpan={8}>No agents configured yet. Add KKB or DKB agents in Settings.</EmptyRow> : data.agents.map((agent) => {
              const gap = agent.raya_total === null ? null : Math.max(0, agent.raya_total - agent.stored_count);
              return <TableRow key={agent.agent_id}>
                <TableCell><div className="max-w-64"><div className="flex items-center gap-2"><p className="truncate font-medium">{agent.name}</p>{!agent.active && <Badge variant="outline" className="shrink-0">Retired</Badge>}</div><p className="truncate font-mono text-[11px] text-muted-foreground">{agent.agent_id}</p></div></TableCell>
                <TableCell><Badge variant="secondary" className="uppercase">{agent.program}</Badge></TableCell>
                <TableCell className="text-right tabular-nums">{agent.raya_total?.toLocaleString("en-IN") ?? "-"}</TableCell>
                <TableCell className="text-right tabular-nums">{agent.stored_count.toLocaleString("en-IN")}</TableCell>
                <TableCell className={cn("text-right tabular-nums", gap !== null && gap > 0 && "font-medium text-destructive")}>{gap?.toLocaleString("en-IN") ?? "-"}</TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatIst(agent.last_call_at)}</TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatIst(agent.synced_at)}</TableCell>
                <TableCell className="text-right tabular-nums">{agent.resume_offset ? agent.resume_offset.toLocaleString("en-IN") : "-"}</TableCell>
              </TableRow>;
            })}
          </TableBody>
        </Table>
        {!data.agents.length && <p className="mt-3 text-xs text-muted-foreground"><Link to="/settings" className="text-brand underline">Open agent settings</Link></p>}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Sync history" description="The latest 20 cron, manual and backfill runs.">
          <Table>
            <TableHeader><TableRow><TableHead>Started</TableHead><TableHead>Trigger</TableHead><TableHead>Duration</TableHead><TableHead>Status</TableHead><TableHead className="text-right" title="A call re-written by a later run counts again"><TermLabel id="data-calls-written" /></TableHead><TableHead>Error</TableHead></TableRow></TableHeader>
            <TableBody>
              {!data.runs.length ? <EmptyRow colSpan={6}>No Raya sync runs yet. Use Sync now to start one.</EmptyRow> : data.runs.map((run) => <TableRow key={run.id}>
                <TableCell className="whitespace-nowrap text-xs">{formatIst(run.started_at)}</TableCell>
                <TableCell className="capitalize">{run.trigger}</TableCell>
                <TableCell>{runDuration(run)}</TableCell>
                <TableCell><StatusBadge status={run.status} /></TableCell>
                <TableCell className="text-right tabular-nums">{run.calls.toLocaleString("en-IN")}</TableCell>
                <TableCell className="max-w-52"><p className="truncate text-xs text-muted-foreground" title={run.error ?? undefined}>{run.error ?? "-"}</p></TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </Panel>

        <Panel title="Sheets sync" description="Existing mastersheet freshness; this pipeline is unchanged by Raya sync.">
          <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground"><Sheet className="h-4 w-4 text-brand" /> Mastersheet rows remain separate from typed Raya calls.</div>
          <Table>
            <TableHeader><TableRow><TableHead>Program</TableHead><TableHead>Last synced</TableHead><TableHead className="text-right"><TermLabel id="data-sheet-rows">Rows</TermLabel></TableHead><TableHead>Status</TableHead><TableHead>Error</TableHead></TableRow></TableHeader>
            <TableBody>
              {!data.sheets.length ? <EmptyRow colSpan={5}>No Sheets sync state has been recorded.</EmptyRow> : data.sheets.map((sheet) => <TableRow key={sheet.program}>
                <TableCell className="font-medium uppercase">{sheet.program}</TableCell>
                <TableCell className="whitespace-nowrap text-xs">{formatIst(sheet.last_synced_at)}</TableCell>
                <TableCell className="text-right tabular-nums">{sheet.row_count.toLocaleString("en-IN")}</TableCell>
                <TableCell><StatusBadge status={sheet.status} /></TableCell>
                <TableCell className="max-w-48"><p className="truncate text-xs text-muted-foreground" title={sheet.last_error ?? undefined}>{sheet.last_error ?? "-"}</p></TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </Panel>
      </div>

      <p className="flex items-center gap-2 text-xs text-muted-foreground"><Database className="h-3.5 w-3.5" /> Transcripts and call outputs are stored separately from call-list reads.</p>
    </div>
  );
}
