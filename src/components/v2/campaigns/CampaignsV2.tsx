import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, ArrowUp } from "lucide-react";
import { toast } from "sonner";
import { useProgram } from "@/programs/context";
import type { ProgramId } from "@/programs/registry";
import { PageHeader } from "@/components/explain/PageHeader";
import { TermInfo } from "@/components/explain/TermInfo";
import { PeriodBar } from "@/components/v2/PeriodBar";
import { Panel } from "@/components/Panel";
import { ErrorState, LoadingState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { humanizeCampaignType } from "@/lib/campaign-name";
import { periodRange, type PeriodKey } from "@/lib/period";
import { listProgramLiveBatches, type LiveBatch } from "@/lib/raya-live.functions";
import { rayaStopBatch } from "@/lib/raya.functions";
import { fetchCampaignTable } from "@/lib/v2/campaigns-data.functions";
import { CAMPAIGN_TERMS } from "@/lib/v2/campaigns-terms";
import {
  CITY_NAME, answerRate, outcomeRate, previousSameType, sortCampaigns,
  type CampaignAgg, type City, type SortKey,
} from "@/lib/v2/campaigns-model";
import { cn } from "@/lib/utils";

const LIVE = new Set(["running", "in_progress", "in progress", "processing", "active", "live", "started", "scheduled", "queued", "pending", "paused", "stopping"]);
const num = (v: number) => v.toLocaleString("en-IN");
const pct = (r: number | null) => (r === null ? "-" : `${(r * 100).toFixed(1)}%`);
const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function pts(now: number | null, before: number | null): string | null {
  if (now === null || before === null) return null;
  const d = (now - before) * 100;
  return `${d > 0 ? "+" : ""}${d.toFixed(1)} pts`;
}

export function CampaignsV2({ period, city, onPeriod, onCity }: {
  period: PeriodKey;
  city: City | undefined;
  onPeriod: (p: PeriodKey) => void;
  onCity: (c: City | undefined) => void;
}) {
  const { programId, setProgramId } = useProgram();
  const range = periodRange(period, new Date());
  const tableFn = useServerFn(fetchCampaignTable);
  const query = useQuery({
    queryKey: ["v2-campaign-table", programId, range.from, range.to, city ?? "all"],
    queryFn: () => tableFn({ data: { program: programId, from: range.from, to: range.to, city } }),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const outcomeTerm = programId === "kkb" ? CAMPAIGN_TERMS.applied : CAMPAIGN_TERMS.checked;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campaigns"
        purpose="Every campaign in the period, live or done, so you can stop, rerun or learn from it."
        sources={["snapshot", "raya"]}
        asOf={`${range.label}: ${shortDate(range.from)} to ${shortDate(range.to)}, campaign dates in IST`}
        toolbar={
          <div className="flex flex-wrap items-center gap-3">
            <PeriodBar value={period} onChange={onPeriod} />
            <ToggleGroup type="single" size="sm" variant="outline" value={programId} onValueChange={(v) => { if (v) setProgramId(v as ProgramId); }} aria-label="Program">
              <ToggleGroupItem value="kkb" className="text-xs">KKB</ToggleGroupItem>
              <ToggleGroupItem value="dkb" className="text-xs">DKB</ToggleGroupItem>
            </ToggleGroup>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              City
              <select aria-label="City" className="h-8 rounded-md border bg-background px-2 text-sm" value={city ?? ""} onChange={(e) => onCity((e.target.value || undefined) as City | undefined)}>
                <option value="">Both cities</option>
                <option value="GZB">{CITY_NAME.GZB}</option>
                <option value="KA">{CITY_NAME.KA}</option>
              </select>
            </label>
          </div>
        }
      />

      <LiveBatches program={programId} />

      <section className="space-y-3" aria-labelledby="campaign-table-title">
        <div>
          <h2 id="campaign-table-title" className="text-base font-semibold">Campaign days</h2>
          <p className="text-xs text-muted-foreground">
            One row per campaign type and date. Uploaded, dialled and answered each mean one thing; open (i) on a column for its definition.
          </p>
        </div>
        {query.isPending ? <LoadingState /> : query.isError ? (
          <ErrorState title="Campaigns could not load" message={query.error.message} onRetry={() => void query.refetch()} />
        ) : (
          <CampaignTable all={query.data.campaigns} from={range.from} to={range.to} outcomeTerm={outcomeTerm} truncated={query.data.truncated} noType={query.data.noType ?? 0} noDate={query.data.noDate ?? 0} />
        )}
      </section>
    </div>
  );
}

function LiveBatches({ program }: { program: ProgramId }) {
  const listFn = useServerFn(listProgramLiveBatches);
  const stopFn = useServerFn(rayaStopBatch);
  const qc = useQueryClient();
  const [stopping, setStopping] = useState<LiveBatch | null>(null);
  const query = useQuery({ queryKey: ["live-batches", program], queryFn: () => listFn({ data: { program } }), staleTime: 20_000, refetchInterval: 30_000, refetchOnWindowFocus: false });
  const stop = useMutation({
    mutationFn: (b: LiveBatch) => stopFn({ data: { batchId: b.batchId } }),
    onSuccess: () => { toast.success("Stop requested."); void qc.invalidateQueries({ queryKey: ["live-batches"] }); void qc.invalidateQueries({ queryKey: ["concurrency-usage"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Stop failed."),
  });
  const live = (query.data?.ok ? query.data.batches : []).filter((b) => LIVE.has(b.status));
  const error = query.data && !query.data.ok ? query.data.error : null;
  const failedAgents = query.data?.ok ? query.data.failedAgents : [];

  return (
    <Panel title="Live now" description="Batches Raya is running or has scheduled, read from Raya every 30 seconds.">
      {query.isPending ? <p className="text-sm text-muted-foreground">Loading batches from Raya...</p>
        : query.isError || error ? <p className="text-sm text-destructive">Raya could not be read: {error ?? query.error?.message}</p>
        : live.length === 0 ? <p className="text-sm text-muted-foreground">Nothing is calling or scheduled right now.</p>
        : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {live.map((b) => {
              const p = b.total > 0 ? Math.round((b.dialed / b.total) * 100) : 0;
              return (
                <li key={b.batchId} className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{b.batchName}</p>
                      <p className="truncate text-xs text-muted-foreground">{b.agentName} · {b.status} · {b.concurrency} lines</p>
                    </div>
                    <Button size="sm" variant="outline" className="shrink-0 text-destructive" disabled={stop.isPending} onClick={() => setStopping(b)}>Stop</Button>
                  </div>
                  <Progress value={p} className="h-1.5" aria-label={`${p}% dialled`} />
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {b.estimated && b.dialed === 0 ? "No counts from Raya yet" : `${b.estimated ? "about " : ""}${num(b.dialed)} of ${b.total ? num(b.total) : "?"} dialled · ${num(b.pickedUp)} picked up`}
                  </p>
                  <Link to="/campaigns/batch/$batchId" params={{ batchId: b.batchId }} className="text-xs font-medium text-brand">Results</Link>
                </li>
              );
            })}
          </ul>
        )}
      {failedAgents.length > 0 && <p role="alert" className="mt-2 text-xs text-amber-700 dark:text-amber-400">{`Raya did not answer for ${failedAgents.join(", ")}, so their batches are not shown.`}</p>}
      <AlertDialog open={!!stopping} onOpenChange={(o) => { if (!o) setStopping(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop {stopping?.batchName}?</AlertDialogTitle>
            <AlertDialogDescription>Raya stops dialling this batch. People not yet called stay uncalled.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep calling</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (stopping) stop.mutate(stopping); setStopping(null); }}>Stop batch</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}

function CampaignTable({ all, from, to, outcomeTerm, truncated, noType, noDate }: { all: CampaignAgg[]; from: string; to: string; outcomeTerm: typeof CAMPAIGN_TERMS.applied; truncated: boolean; noType: number; noDate: number }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "date", dir: "desc" });
  const rows = useMemo(() => {
    const inPeriod = all.filter((c) => c.date >= from && c.date <= to);
    return sortCampaigns(inPeriod, sort.key, sort.dir).map((c) => ({ c, prev: previousSameType(all, c) }));
  }, [all, from, to, sort]);
  const T = CAMPAIGN_TERMS;
  const outcomeLabel = outcomeTerm.label;

  const unplaced = (noType > 0 || noDate > 0) && (
    <p className="text-xs text-muted-foreground">
      {[noType > 0 && `${num(noType)} call rows in this period have no campaign type`, noDate > 0 && `${num(noDate)} call rows (any date) have no usable campaign or call date`].filter(Boolean).join("; ")}, so they are not in the table.
    </p>
  );
  if (rows.length === 0) return <Panel><p className="py-6 text-center text-sm text-muted-foreground">The call sheet has no campaigns in this period.</p>{unplaced}</Panel>;

  const head = (key: SortKey, label: string, term?: typeof T.uploaded, right = true) => {
    const active = sort.key === key;
    return (
      <TableHead className={cn(right && "text-right")} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
        <span className={cn("inline-flex items-center gap-0.5", right && "justify-end")}>
          <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort({ key, dir: active && sort.dir === "desc" ? "asc" : "desc" })}>
            {label}
            {active && (sort.dir === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />)}
          </button>
          {term && <TermInfo term={term} />}
        </span>
      </TableHead>
    );
  };
  const link = (c: CampaignAgg) => ({ to: "/campaigns/$campaign" as const, params: { campaign: c.type }, search: { date: c.date, channel: undefined } });

  return (
    <>
      {unplaced}
      {truncated && <p role="alert" className="text-xs text-amber-700 dark:text-amber-400">Too many rows to read at once, so some rows are missing (not only older ones). Pick a shorter period.</p>}
      <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
        <Table>
          <TableHeader>
            <TableRow>
              {head("date", "Date", undefined, false)}
              {head("type", "Bot and campaign", undefined, false)}
              {head("city", "City", undefined, false)}
              {head("uploaded", "Uploaded", T.uploaded)}
              {head("dialled", "Dialled", T.dialled)}
              {head("answerRate", "Answered", T.answered)}
              {head("outcomeRate", outcomeLabel, outcomeTerm)}
              <TableHead className="text-right"><span className="inline-flex items-center gap-0.5">vs previous<TermInfo term={T.previous} /></span></TableHead>
              <TableHead className="text-right"><span className="inline-flex items-center gap-0.5">n<TermInfo term={T.n} /></span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ c, prev }) => (
              <TableRow key={`${c.type}|${c.date}`}>
                <TableCell className="whitespace-nowrap text-xs">{shortDate(c.date)}</TableCell>
                <TableCell><Link {...link(c)} className="font-medium hover:underline">{humanizeCampaignType(c.type)}</Link></TableCell>
                <TableCell className="text-xs">{c.city ? CITY_NAME[c.city] : "Both"}</TableCell>
                <TableCell className="text-right tabular-nums">{num(c.uploaded)}</TableCell>
                <TableCell className="text-right tabular-nums">{num(c.dialled)}</TableCell>
                <TableCell className="text-right tabular-nums">{num(c.answered)} <span className="text-xs text-muted-foreground">({pct(answerRate(c))})</span></TableCell>
                <TableCell className="text-right tabular-nums">{num(c.outcome)} <span className="text-xs text-muted-foreground">({pct(outcomeRate(c))})</span></TableCell>
                <TableCell className="text-right text-xs tabular-nums"><VsPrevious c={c} prev={prev} outcomeLabel={outcomeLabel} /></TableCell>
                <TableCell className="text-right text-xs tabular-nums">{c.dialled < 30 ? <span className="text-muted-foreground">thin (n={c.dialled})</span> : num(c.dialled)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="space-y-3 md:hidden">
        {rows.map(({ c, prev }) => (
          <li key={`${c.type}|${c.date}`}>
            <Link {...link(c)} className="block rounded-xl border bg-card p-4">
              <p className="font-medium">{humanizeCampaignType(c.type)}</p>
              <p className="text-xs text-muted-foreground">{shortDate(c.date)} · {c.city ? CITY_NAME[c.city] : "Both cities"}{c.dialled < 30 ? ` · thin (n=${c.dialled})` : ""}</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm tabular-nums">
                <dt className="text-muted-foreground">Uploaded</dt><dd className="text-right">{num(c.uploaded)}</dd>
                <dt className="text-muted-foreground">Dialled</dt><dd className="text-right">{num(c.dialled)}</dd>
                <dt className="text-muted-foreground">Answered</dt><dd className="text-right">{num(c.answered)} ({pct(answerRate(c))})</dd>
                <dt className="text-muted-foreground">{outcomeLabel}</dt><dd className="text-right">{num(c.outcome)} ({pct(outcomeRate(c))})</dd>
              </dl>
              <p className="mt-2 text-xs text-muted-foreground"><VsPrevious c={c} prev={prev} outcomeLabel={outcomeLabel} /></p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function VsPrevious({ c, prev, outcomeLabel }: { c: CampaignAgg; prev: CampaignAgg | null; outcomeLabel: string }) {
  if (!prev) return <span className="text-muted-foreground">No earlier one in 30 days</span>;
  const a = pts(answerRate(c), answerRate(prev));
  const o = pts(outcomeRate(c), outcomeRate(prev));
  return (
    <span title={`Previous: ${humanizeCampaignType(prev.type)}, ${shortDate(prev.date)}, n=${prev.dialled}`} className={cn(prev.dialled < 30 && "text-muted-foreground")}>
      Answered {a ?? "-"} · {outcomeLabel} {o ?? "-"}
      {prev.dialled < 30 ? ` · thin (n=${prev.dialled})` : ""}
    </span>
  );
}
