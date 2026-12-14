import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Download, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/auth/context";
import { ErrorState } from "@/components/EmptyState";
import { PageHeader } from "@/components/explain/PageHeader";
import { TermLabel } from "@/components/explain/TermLabel";
import { Panel } from "@/components/Panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { campaignIssuesFn, campaignReportFn, doctorFn, issuesFn, runIssuesBackfillFn } from "@/lib/bot-doctor.functions";
import type { BotReport, DoctorGoals } from "@/lib/bot-doctor/doctor.server";
import { fmtInt, fmtPct } from "@/lib/bot-doctor/format";
import type { Issue } from "@/lib/bot-doctor/issues.server";
import { KINDS, PRIORITIES, STATUSES, type DoctorSearch, type OnSearch } from "@/lib/bot-doctor/search";
import { reportText, rowKey, sheetCsvRows, urlSelection, type Row } from "@/lib/bot-doctor/report";
import { cn } from "@/lib/utils";
import { IssueDrawer } from "./IssueDrawer";
import { IssuesTable } from "./IssuesTable";
import { FixList } from "@/components/v2/ops/FixList";
import { useSyncFreshness } from "@/components/v2/ops/useSyncFreshness";
import { FreshnessChip } from "@/components/v2/FreshnessChip";

function csv(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
async function downloadRows(rows: Row[], mode: "period" | "campaign") {
  const sheet = sheetCsvRows(rows, mode);
  const content = [sheet.header, ...sheet.rows].map((row) => row.map(csv).join(",")).join("\r\n");
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const filename = `bot-issues-${day}.csv`;
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const file = new File([blob], filename, { type: blob.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (error) { if ((error as DOMException).name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function GoalCards({ goals }: { goals: DoctorGoals }) {
  const cards = [
    { term: "bd-apps-per-100", value: goals.applications.value.toFixed(1), target: "Goal 6", good: goals.applications.good },
    { term: "bd-said-nothing", value: fmtPct(goals.silence.value, 1), target: "Goal under 10%", good: goals.silence.good },
    { term: "bd-never-answering", value: fmtPct(goals.unreachable.value, 1), target: "Goal under 5%", good: goals.unreachable.good },
    { term: "bd-campaign-days", value: fmtInt(goals.campaignDays.value), target: "Goal every weekday (12)", good: goals.campaignDays.good },
  ];
  return <div className="space-y-1.5"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map((card) => <div key={card.term} className="rounded-xl border bg-card p-4">
    <div className="flex items-start justify-between gap-3"><p className="text-xs font-medium text-muted-foreground"><TermLabel id={card.term} /></p><span className={cn("mt-1 h-2.5 w-2.5 shrink-0 rounded-full", card.good ? "bg-emerald-500" : "bg-amber-500")} /></div>
    <p className="mt-3 text-2xl font-semibold tracking-tight">{card.value}</p><p className="mt-1 text-xs text-muted-foreground">{card.target}</p>
  </div>)}</div><p className="text-xs text-muted-foreground">Goals use fixed windows (14 or 30 days ending yesterday) and ignore the 1/7/30-day toggle.</p></div>;
}

function HealthStrip({ bots }: { bots: BotReport[] }) {
  return <Panel title="Bot health" description="Answered calls, results and live issue signals for the selected period.">
    {!bots.length ? <p className="py-4 text-sm text-muted-foreground">No active bot calls in this period.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground">
      <th className="pb-2 font-medium">Bot</th><th className="pb-2 font-medium"><TermLabel id="bd-answered">Answered</TermLabel></th><th className="pb-2 font-medium"><TermLabel id="bd-main-result">Main result</TermLabel></th><th className="pb-2 font-medium"><TermLabel id="bd-said-nothing">Said nothing</TermLabel></th><th className="pb-2 font-medium"><TermLabel id="bd-open-high">Open High</TermLabel></th><th className="pb-2 font-medium"><TermLabel id="bd-real-changes">Real changes</TermLabel></th>
    </tr></thead><tbody>{bots.map((bot) => <tr key={bot.agent} className="border-b last:border-0"><td className="py-3 pr-4 font-medium">{bot.agent}</td><td className="py-3 pr-4">{fmtInt(bot.answered)}</td>
      <td className="py-3 pr-4">{bot.result.label} {fmtInt(bot.result.n)} of {fmtInt(bot.result.of)} <span className="text-muted-foreground">({bot.result.of ? fmtPct(bot.result.n / bot.result.of, 1) : "-"})</span></td>
      <td className="py-3 pr-4">{fmtPct(bot.noWords, 1)}</td><td className="py-3 pr-4"><Badge variant={bot.openHigh ? "destructive" : "secondary"}>{bot.openHigh}</Badge></td><td className="py-3">{bot.changes}</td></tr>)}</tbody></table></div>}
  </Panel>;
}

function FilterSelect({ label, value, values, onChange, defaultValue = "all", defaultLabel, labels }: {
  label: string; value?: string; values: readonly string[]; onChange: (value?: string) => void;
  defaultValue?: string; defaultLabel?: string; labels?: Record<string, string>;
}) {
  return <Select value={value ?? defaultValue} onValueChange={(v) => onChange(v === defaultValue ? undefined : v)}><SelectTrigger aria-label={label} className="w-full sm:w-44"><SelectValue placeholder={label} /></SelectTrigger>
    <SelectContent><SelectItem value={defaultValue}>{defaultLabel ?? `All ${label.toLowerCase()}`}</SelectItem>{values.map((v) => <SelectItem key={v} value={v}>{labels?.[v] ?? v}</SelectItem>)}</SelectContent></Select>;
}

function BarList({ title, rows }: { title: string; rows: { bucket: string; calls: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.calls));
  return <div><h4 className="text-sm font-medium">{title}</h4><div className="mt-3 space-y-2">{rows.map((r) => <div key={r.bucket} className="grid grid-cols-[70px_1fr_36px] items-center gap-2 text-xs"><span>{r.bucket}</span><div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-brand" style={{ width: `${r.calls / max * 100}%` }} /></div><span className="text-right">{r.calls}</span></div>)}</div></div>;
}

export function BotDoctorPage({ search, onSearch }: { search: DoctorSearch; onSearch: OnSearch }) {
  const { isAdmin } = useAuth(); const queryClient = useQueryClient();
  const days = search.days ?? 7; const tab = search.tab ?? "issues";
  const doctor = useServerFn(doctorFn); const issuesCall = useServerFn(issuesFn);
  const reportCall = useServerFn(campaignReportFn); const campaignIssuesCall = useServerFn(campaignIssuesFn);
  const backfillCall = useServerFn(runIssuesBackfillFn);
  const freshness = useSyncFreshness();
  const doctorQuery = useQuery({ queryKey: ["bot-doctor", "doctor", days], queryFn: () => doctor({ data: { days } }) });
  const issuesQuery = useQuery({ queryKey: ["bot-doctor", "issues", days], queryFn: () => issuesCall({ data: { days } }) });
  const reportQuery = useQuery({ queryKey: ["bot-doctor", "report", search.batch], queryFn: () => reportCall({ data: { batchId: search.batch } }), enabled: tab === "report" });
  const selectedBatch = reportQuery.data?.batchId;
  const campaignQuery = useQuery({ queryKey: ["bot-doctor", "campaign-issues", selectedBatch], queryFn: () => campaignIssuesCall({ data: { batchId: selectedBatch! } }), enabled: tab === "report" && !!selectedBatch });
  const [scanMessage, setScanMessage] = useState("");
  const [scanned, setScanned] = useState(0);
  const stopScan = useRef(false);
  const backfill = useMutation({
    // Each round scans up to 2,000 calls on the server; progress shows after every round and Stop ends after the current one.
    mutationFn: async () => {
      let total = 0; let more = true; let rounds = 0;
      stopScan.current = false; setScanned(0);
      while (more && !stopScan.current && rounds++ < 100) {
        const result = await backfillCall(); total += result.scanned; more = result.more && result.scanned > 0;
        setScanned(total);
      }
      return { total, stopped: more && stopScan.current };
    },
    onSuccess: ({ total, stopped }) => { const text = `${fmtInt(total)} calls scanned${stopped ? ", stopped before the end" : ""}`; setScanMessage(text); toast.success(text); queryClient.invalidateQueries({ queryKey: ["bot-doctor"] }); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Scan failed"),
  });

  const allPeriod = useMemo(() => (issuesQuery.data?.issues ?? []) as Issue[], [issuesQuery.data]);
  const selectedBot = search.bot && doctorQuery.data?.bots.some((b) => b.agent === search.bot) ? search.bot : doctorQuery.data?.bots[0]?.agent;
  const activeRows: Row[] = tab === "report" ? campaignQuery.data?.issues ?? [] : tab === "bots" ? allPeriod.filter((i) => i.agent === selectedBot) : allPeriod;
  const selection = urlSelection(activeRows, search, onSearch);
  const selectedIssue = activeRows.find((i) => rowKey(i) === selection.selected) ?? null;
  const filtered = allPeriod.filter((i) =>
    (!search.bot || i.agent === search.bot) && (!search.priority || i.priority === search.priority) &&
    (!search.kind || i.kind === search.kind) &&
    (search.status === "all" ? true : search.status ? i.status === search.status : i.status !== "Expected"));
  if (selectedIssue && tab === "issues" && !filtered.some((i) => rowKey(i) === rowKey(selectedIssue))) filtered.push(selectedIssue);
  const retry = () => { doctorQuery.refetch(); issuesQuery.refetch(); reportQuery.refetch(); campaignQuery.refetch(); };
  const summary = reportQuery.data?.summary;
  const behaviour = issuesQuery.data?.behaviour.find((b) => b.agent === selectedBot);
  const botReport = doctorQuery.data?.bots.find((b) => b.agent === selectedBot);

  return <div className="space-y-5 p-4 md:p-6">
    <PageHeader title="Bot Doctor" purpose="Find bot script and tool problems from transcripts, and track each one until it is fixed." sources={["raya"]} asOf={<FreshnessChip sources={freshness.chip(["raya"])} />} actions={
      <div className="inline-flex rounded-lg bg-muted p-1">{(["issues", "bots", "report"] as const).map((value) => <button key={value} type="button" onClick={() => onSearch({ tab: value === "issues" ? undefined : value, issue: undefined })} className={cn("rounded-md px-3 py-1.5 text-sm", tab === value ? "bg-background shadow-sm" : "text-muted-foreground")}>{value === "issues" ? "Issues" : value === "bots" ? "Bots" : "Campaign report"}</button>)}</div>} />
    <div className="flex justify-end"><div className="inline-flex rounded-lg bg-muted p-1" aria-label="Report period">{([1, 7, 30] as const).map((value) => <button key={value} type="button" aria-pressed={days === value} onClick={() => onSearch({ days: value === 7 ? undefined : value })} className={cn("rounded-md px-3 py-1.5 text-sm", days === value ? "bg-background shadow-sm" : "text-muted-foreground")}>{value} {value === 1 ? "day" : "days"}</button>)}</div></div>
    {(doctorQuery.isError || issuesQuery.isError) ? <ErrorState title="Bot Doctor is unavailable" message={(doctorQuery.error ?? issuesQuery.error)?.message ?? "Could not load the report"} onRetry={retry} /> : <>
      {doctorQuery.isLoading ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-28" />)}</div> : doctorQuery.data && <GoalCards goals={doctorQuery.data.goals} />}
      {doctorQuery.data && <HealthStrip bots={doctorQuery.data.bots} />}
    </>}

    {tab === "issues" && <section className="space-y-4"><div className="flex flex-wrap items-center gap-2">
      <FilterSelect label="Bots" value={search.bot} values={doctorQuery.data?.bots.map((b) => b.agent) ?? []} onChange={(bot) => onSearch({ bot })} />
      <FilterSelect label="Priority" value={search.priority} values={PRIORITIES} onChange={(priority) => onSearch({ priority: priority as DoctorSearch["priority"] })} />
      <FilterSelect label="Status" value={search.status} values={["all", ...STATUSES]} defaultValue="default" defaultLabel="All but Expected" labels={{ all: "Every status" }} onChange={(status) => onSearch({ status: status as DoctorSearch["status"] })} />
      <FilterSelect label="Kind" value={search.kind} values={KINDS} onChange={(kind) => onSearch({ kind: kind as DoctorSearch["kind"] })} />
      <Button variant="outline" size="sm" className="ml-auto" onClick={() => void downloadRows(filtered, "period")} disabled={!filtered.length}><Download className="mr-2 h-4 w-4" />Download CSV</Button>
    </div>{issuesQuery.isLoading ? <Skeleton className="h-80" /> : <FixList rows={filtered} selected={selection.selected} onSelect={selection.onSelect} />}</section>}

    {tab === "bots" && <section className="space-y-5"><div className="flex flex-wrap items-center gap-2"><FilterSelect label="Bots" value={selectedBot} values={doctorQuery.data?.bots.map((b) => b.agent) ?? []} onChange={(bot) => onSearch({ bot })} />
      {isAdmin && <><Button variant="outline" size="sm" onClick={() => backfill.mutate()} disabled={backfill.isPending}><RefreshCw className={cn("mr-2 h-4 w-4", backfill.isPending && "animate-spin")} />{backfill.isPending ? "Scanning…" : "Scan all calls"}</Button>
        {backfill.isPending && <Button variant="ghost" size="sm" onClick={() => { stopScan.current = true; }}>Stop</Button>}
        <span className="text-sm text-muted-foreground" role="status" aria-live="polite">{backfill.isPending ? `${fmtInt(scanned)} calls scanned so far, still going` : scanMessage}</span></>}</div>
      {!botReport ? <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">No active bot data in this period.</div> : <>
        <Panel title="Answered calls by outcome" term="bd-outcomes"><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{botReport.outcomes.map((outcome) => <div key={outcome.outcome} className="rounded-lg border p-3"><div className="flex justify-between gap-2"><span className="text-sm font-medium">{outcome.text}</span><span className="text-sm">{outcome.n} · {fmtPct(outcome.share, 1)}</span></div>{!!outcome.examples.length && <p className="mt-2 break-all font-mono text-[11px] text-muted-foreground">Examples: {outcome.examples.join(", ")}</p>}</div>)}</div></Panel>
        {behaviour && <><div className="grid gap-5 lg:grid-cols-2"><Panel title="Where people leave" term="bd-leave-time"><BarList title="By approximate seconds" rows={behaviour.leave.bySeconds} /></Panel><Panel title="Bot lines before leaving"><BarList title="By bot lines" rows={behaviour.leave.byBotLines} /></Panel></div>
          <Panel title="Most common last bot lines"><div className="space-y-2">{behaviour.leave.lastLines.map((line) => <div key={line.line} className="flex justify-between gap-4 text-sm"><span>{line.line}</span><span className="shrink-0 text-muted-foreground">{line.calls} · {fmtPct(line.share, 1)}</span></div>)}</div></Panel>
          <Panel title="Step sequences" term="bd-step-sequences"><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="pb-2">Sequence</th><th className="pb-2">Calls</th><th className="pb-2">Share</th><th className="pb-2">Success</th><th className="pb-2">Left early</th></tr></thead><tbody>{behaviour.sequences.map((s) => <tr key={s.seq} className="border-b last:border-0"><td className="py-2 pr-3">{s.seq}</td><td>{s.calls}</td><td>{fmtPct(s.share, 1)}</td><td>{s.success === null ? "-" : fmtPct(s.success, 1)}</td><td>{fmtPct(s.leftEarly, 1)}</td></tr>)}</tbody></table></div></Panel></>}
        <IssuesTable rows={activeRows} selected={selection.selected} onSelect={selection.onSelect} />
      </>}</section>}

    {tab === "report" && <section className="space-y-5">{reportQuery.isError ? <ErrorState title="Campaign report unavailable" message={reportQuery.error.message} onRetry={() => reportQuery.refetch()} /> : reportQuery.isLoading ? <Skeleton className="h-80" /> : !summary ? <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">No campaigns with synced calls yet.</div> : <>
      <div className="flex flex-wrap items-center gap-2"><Select value={summary.batchId} onValueChange={(batch) => onSearch({ batch })}><SelectTrigger aria-label="Campaign" className="w-full sm:w-96"><SelectValue /></SelectTrigger><SelectContent>{(reportQuery.data?.campaigns ?? []).map((c) => <SelectItem key={c.batchId} value={c.batchId}>{c.name ?? c.batchId}{c.finished ? "" : " (running)"}</SelectItem>)}</SelectContent></Select>
        <Button variant="outline" size="sm" onClick={() => void downloadRows(activeRows, "campaign")} disabled={!activeRows.length}><Download className="mr-2 h-4 w-4" />Download for sheet</Button></div>
      <Panel title={summary.name ?? summary.batchId} description={`${summary.day} · ${summary.agent}${summary.where ? ` · ${summary.where}` : ""}`}><div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">{([["People", summary.people], ["Picked up", summary.reached], ["Stayed 90 s+", summary.stayed], ...summary.results.map((r) => [/^(engaged|applied)$/i.test(r.label) ? `${r.label} calls` : r.label, r.n] as [string, number])] as [string, number][]).map(([label, value]) => <div key={label}><p className="text-xs text-muted-foreground">{label === "People" ? <TermLabel id="bd-campaign-people">People</TermLabel> : label}</p><p className="mt-1 text-xl font-semibold">{fmtInt(value)}</p></div>)}</div></Panel>
      {campaignQuery.isLoading ? <Skeleton className="h-72" /> : campaignQuery.isError ? <ErrorState title="Campaign issues unavailable" message={campaignQuery.error.message} onRetry={() => campaignQuery.refetch()} /> : <IssuesTable rows={activeRows} mode="campaign" selected={selection.selected} onSelect={selection.onSelect} />}
      <Panel title="What happened" action={<Button variant="outline" size="sm" onClick={async () => { await navigator.clipboard.writeText(reportText(summary, activeRows, campaignQuery.data?.previous ?? null)); toast.success("Report copied"); }}><Copy className="mr-2 h-4 w-4" />Copy</Button>}><pre className="whitespace-pre-wrap font-sans text-sm text-muted-foreground">{reportText(summary, activeRows, campaignQuery.data?.previous ?? null)}</pre></Panel>
    </>}</section>}
    <IssueDrawer issue={selectedIssue} admin={isAdmin} onClose={() => selection.onSelect(null)} onSaved={() => { issuesQuery.refetch(); campaignQuery.refetch(); doctorQuery.refetch(); }} />
  </div>;
}
