import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ErrorState } from "@/components/EmptyState";
import { Panel } from "@/components/Panel";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getCampaignDeep, type CampaignBatchPeer, type CampaignDeepData } from "@/lib/campaign-batches.functions";
import { bestWorstDays, bestWorstHour, byAttempt, endStages, peopleFunnel } from "@/lib/campaign-deep";
import { cn } from "@/lib/utils";

const number = (value: number | null | undefined) => (value ?? 0).toLocaleString("en-IN");
const percent = (value: number | null) => value === null ? "—" : `${(value * 100).toFixed(1)}%`;
const ratio = (value: number, base: number) => base ? value / base : null;
const talk = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : value < 60 ? `${Math.round(value)}s` : `${Math.floor(value / 60)}m ${Math.round(value % 60)}s`;
const date = (value: string | null) => value ? new Date(`${value}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }) : "—";
const capitalize = (value: string) => value ? value[0]!.toUpperCase() + value.slice(1) : value;

export function DeepDiveLoading() {
  return <div className="space-y-6" aria-label="Loading Raya call results"><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-32" />)}</div><div className="grid gap-4 xl:grid-cols-2"><Skeleton className="h-80" /><Skeleton className="h-80" /></div><Skeleton className="h-72" /></div>;
}
function Empty({ children }: { children: string }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>;
}
function Definition({ label, children }: { label: string; children: string }) {
  return <details className="mt-2 text-[11px] text-muted-foreground"><summary className="cursor-pointer">What is {label}?</summary><p className="mt-1 leading-relaxed">{children}</p></details>;
}
function Headline({ label, value, detail, definition }: { label: string; value: string; detail: string; definition: string }) {
  return <div className="rounded-xl border bg-card p-4"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-[11px] text-muted-foreground">{detail}</p><Definition label={label}>{definition}</Definition></div>;
}
function HorizontalBar({ value, total, muted = false }: { value: number; total: number; muted?: boolean }) {
  return <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", muted ? "bg-muted-foreground/30" : "bg-brand")} style={{ width: `${total ? Math.max(0, Math.min(100, value / total * 100)) : 0}%` }} /></div>;
}

export function BatchDeepDive({ deep, peers = [], currentBatchId }: { deep: CampaignDeepData; peers?: CampaignBatchPeer[]; currentBatchId?: string }) {
  const funnel = peopleFunnel(deep);
  const attempts = byAttempt(deep.people);
  const stages = endStages(deep.stages);
  const hourExtremes = bestWorstHour(deep.hours);
  const dayExtremes = bestWorstDays(deep.daily);
  const maxAttempt = Math.max(1, ...attempts.map((row) => row.reached + row.neverReached));
  const maxDrop = Math.max(1, ...deep.drops.map((row) => row.calls));
  const talkLabels = ["Under 30s", "30–60s", "1–2 min", "2–5 min", "5 min+"];
  const talkRows = talkLabels.map((label, b) => ({ label, calls: deep.talk.find((row) => row.b === b)?.calls ?? 0 }));
  const maxTalk = Math.max(1, ...talkRows.map((row) => row.calls));
  const daily = deep.daily.map((row) => ({ ...row, label: date(row.day), unanswered: Math.max(0, row.calls - row.connected) }));

  return <div className="space-y-6">
    <nav aria-label="Batch result sections" className="flex flex-wrap gap-2 text-xs">
      {[["reach", "1 Reach"], ["endings", "2 Why calls ended"], ["timing", "3 When people pick up"], ...(peers.length >= 2 ? [["peers", "4 Other campaigns"]] : [])].map(([id, label]) => <a key={id} href={`#${id}`} className="rounded-full border bg-card px-3 py-1.5 text-muted-foreground hover:text-foreground">{label}</a>)}
    </nav>

    <section aria-label="Raya call headline metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Headline label="Calls" value={number(deep.kpis.calls)} detail={`${deep.daily.length} calling ${deep.daily.length === 1 ? "day" : "days"}`} definition="Synced non-test Raya calls in this selection." />
      <Headline label="Connect rate" value={percent(ratio(deep.kpis.outConnected, deep.kpis.outCalls))} detail={`${number(deep.kpis.connected)} connected · ${talk(deep.kpis.avgTalkS)} avg talk${dayExtremes ? ` · Best ${date(dayExtremes.best.day)}` : ""}`} definition="Outbound connected calls divided by outbound calls. Inbound calls are excluded." />
      <Headline label="Engaged rate" value={deep.kpis.engagedReported ? percent(ratio(deep.kpis.engaged, deep.kpis.engagedReported)) : "Not reported"} detail={`${number(deep.kpis.engaged)} engaged · ${number(deep.kpis.engagedReported)} reported`} definition="Engaged calls divided by calls with an engaged value. A missing base is not zero percent." />
      <Headline label="Applied" value={number(deep.kpis.applied)} detail={deep.kpis.appliedReported ? `${percent(ratio(deep.kpis.applied, deep.kpis.appliedReported))} of ${number(deep.kpis.appliedReported)} reported` : "Not reported"} definition="Calls reporting an application, measured only against calls with an applied value." />
    </section>

    <section id="reach" className="grid scroll-mt-24 gap-4 xl:grid-cols-2">
      <Panel title="Funnel in people" description="Distinct people use phone key, falling back to call ID. The largest loss is highlighted.">
        <div className="space-y-3">{funnel.map((step) => <div key={step.id} className={cn("rounded-lg border p-3", step.biggestLoss ? "border-destructive/40 bg-destructive/5" : "bg-muted/20")}>
          <div className="flex items-center justify-between gap-3"><span className="text-sm font-medium">{step.label}</span><span className="text-lg font-semibold tabular-nums">{step.value === null ? "Not reported" : number(step.value)}</span></div>
          {step.before !== null && <p className="mt-1 text-[11px] text-muted-foreground">{step.lost === null ? `Base: ${number(step.reported)} reported people` : `${number(step.lost)} lost · ${percent(step.lostShare)} of previous step`}{step.biggestLoss && <span className="ml-2 font-medium text-destructive">Largest loss</span>}</p>}
        </div>)}</div>
      </Panel>
      <Panel title="Retries" description="Never-reached people by attempts; reached people by the attempt that first connected.">
        <div className="space-y-4">{attempts.map((row) => <div key={row.attempt}><div className="mb-1 flex items-center justify-between text-xs"><span className="font-medium">{row.label} {row.attempt === 4 ? "attempts" : `attempt${row.attempt === 1 ? "" : "s"}`}</span><span className="text-muted-foreground">{number(row.reached + row.neverReached)} people</span></div><div className="flex items-center gap-2"><HorizontalBar value={row.reached + row.neverReached} total={maxAttempt} /><span className="w-40 text-right text-[11px] text-muted-foreground">{number(row.reached)} reached · {number(row.neverReached)} never</span></div></div>)}</div>
      </Panel>
    </section>

    <section id="endings" className="scroll-mt-24 space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="How far answered calls got" description={`${number(stages.staged)} staged · ${number(stages.missing)} not read yet / no transcript`}>
          {stages.total === 0 || stages.staged === 0 ? <Empty>No transcripts read yet</Empty> : <div className="space-y-3">{stages.rows.map((row) => <div key={row.stage}><div className="mb-1 flex justify-between gap-3 text-xs"><span>{row.label}</span><span className="tabular-nums text-muted-foreground">{number(row.calls)} · {percent(row.share)}</span></div><HorizontalBar value={row.calls} total={stages.staged} /></div>)}</div>}
        </Panel>
        <Panel title="Reason the bot gave" description="Connected calls, normalized to lowercase; missing values read No reason given.">
          {!deep.drops.length ? <Empty>No reason given</Empty> : <Table><TableHeader><TableRow><TableHead>Reason</TableHead><TableHead className="text-right">Calls</TableHead><TableHead className="text-right">Avg talk</TableHead><TableHead className="text-right">Engaged</TableHead></TableRow></TableHeader><TableBody>{deep.drops.map((row) => <TableRow key={row.label}><TableCell><div className="flex min-w-40 items-center gap-2"><span className="min-w-32 capitalize">{capitalize(row.label)}</span><HorizontalBar value={row.calls} total={maxDrop} /></div></TableCell><TableCell className="text-right tabular-nums">{number(row.calls)}</TableCell><TableCell className="text-right">{talk(row.avg_talk_s)}</TableCell><TableCell className="text-right tabular-nums">{number(row.engaged)}</TableCell></TableRow>)}</TableBody></Table>}
        </Panel>
      </div>
      <Panel title="Talk time" description="Connected calls with a reported duration.">
        <div className="grid gap-3 sm:grid-cols-5">{talkRows.map((row) => <div key={row.label} className="rounded-lg border bg-muted/20 p-3"><p className="text-xs text-muted-foreground">{row.label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{number(row.calls)}</p><div className="mt-2 flex"><HorizontalBar value={row.calls} total={maxTalk} /></div></div>)}</div>
      </Panel>
    </section>

    <section id="timing" className="grid scroll-mt-24 gap-4 xl:grid-cols-2">
      <Panel title="Calls per day" description={`IST calendar days. Days under 50 calls are grey.${dayExtremes ? ` Best ${date(dayExtremes.best.day)}; worst ${date(dayExtremes.worst.day)}.` : ""}`}>
        {!daily.length ? <Empty>No calls yet: calls appear after the next sync</Empty> : <div className="h-72" role="img" aria-label="Stacked connected and unanswered calls per day"><ResponsiveContainer width="100%" height="100%"><BarChart data={daily}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="label" fontSize={11} minTickGap={20} /><YAxis fontSize={11} allowDecimals={false} /><Tooltip /><Bar dataKey="connected" name="Connected" stackId="calls" isAnimationActive={false}>{daily.map((row) => <Cell key={row.day} fill={row.calls < 50 ? "var(--muted-foreground)" : "var(--brand)"} fillOpacity={row.calls < 50 ? 0.35 : 1} />)}</Bar><Bar dataKey="unanswered" name="Unanswered" stackId="calls" fill="var(--border)" isAnimationActive={false} /></BarChart></ResponsiveContainer></div>}
      </Panel>
      <Panel title="Calls by hour" description={`IST hour. Best/worst need at least 30 calls in two hours.${hourExtremes ? ` Best ${hourExtremes.best.hour}:00; worst ${hourExtremes.worst.hour}:00.` : ""}`}>
        {!deep.hours.length ? <Empty>No calls yet: calls appear after the next sync</Empty> : <div className="h-72" role="img" aria-label="Calls by IST hour"><ResponsiveContainer width="100%" height="100%"><BarChart data={deep.hours.map((row) => ({ ...row, label: `${row.hour}:00` }))}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="label" fontSize={11} /><YAxis fontSize={11} allowDecimals={false} /><Tooltip /><Bar dataKey="calls" name="Calls" isAnimationActive={false}>{deep.hours.map((row) => <Cell key={row.hour} fill={hourExtremes?.best.hour === row.hour ? "var(--brand)" : hourExtremes?.worst.hour === row.hour ? "var(--destructive)" : "var(--chart-2)"} />)}</Bar></BarChart></ResponsiveContainer></div>}
      </Panel>
    </section>

    {peers.length >= 2 && <section id="peers" className="scroll-mt-24"><Panel title="Same bot, other campaigns" description="This batch plus the bot's latest other batches. Shares use answered calls with a real stage.">
      <Table><TableHeader><TableRow><TableHead>Batch</TableHead><TableHead>First day</TableHead><TableHead className="text-right">People</TableHead><TableHead className="text-right">Reached</TableHead><TableHead className="text-right">Answered</TableHead><TableHead className="text-right">Voicemail</TableHead><TableHead className="text-right">No words</TableHead><TableHead className="text-right">Opening</TableHead><TableHead className="text-right">Talk</TableHead></TableRow></TableHeader><TableBody>{peers.map((peer) => <TableRow key={peer.batch_id} className={peer.batch_id === currentBatchId ? "bg-brand-soft" : undefined}><TableCell><Link to="/campaigns/batch/$batchId" params={{ batchId: peer.batch_id }} className="font-medium text-brand underline">{peer.name || peer.batch_id}</Link></TableCell><TableCell>{date(peer.first_day)}</TableCell><TableCell className="text-right tabular-nums">{number(peer.people)}</TableCell><TableCell className="text-right tabular-nums">{number(peer.reached)}</TableCell><TableCell className="text-right tabular-nums">{number(peer.answered)}</TableCell>{[["voicemail", peer.voicemail], ["no_words", peer.no_words], ["opening", peer.opening], ["talk", peer.talk]].map(([key, value]) => <TableCell key={key as string} className="text-right tabular-nums">{peer.staged ? percent((value as number) / peer.staged) : "—"}</TableCell>)}</TableRow>)}</TableBody></Table>
    </Panel></section>}
  </div>;
}

export function CampaignDeepPanel({ program, campaignType, date: campaignDate }: { program: "kkb" | "dkb"; campaignType: string; date: string | null }) {
  const fetchDeep = useServerFn(getCampaignDeep);
  const query = useQuery({
    queryKey: ["campaign-raya-deep", program, campaignType, campaignDate],
    queryFn: () => fetchDeep({ data: { program, campaignType, date: campaignDate! } }),
    enabled: Boolean(campaignDate),
    staleTime: 5 * 60_000,
  });
  if (!campaignDate) return <Panel title="Raya calls (synced)"><Empty>No Raya batch recorded for this campaign</Empty></Panel>;
  if (query.isLoading) return <DeepDiveLoading />;
  if (query.isError) return <ErrorState title="Raya calls could not load" message="The synced batch results are unavailable." onRetry={() => void query.refetch()} />;
  const data = query.data;
  if (!data?.batchIds.length) return <Panel title="Raya calls (synced)"><Empty>No Raya batch recorded for this campaign</Empty></Panel>;
  return <section className="space-y-4" aria-label="Raya calls synced"><div><h2 className="text-lg font-semibold">Raya calls (synced)</h2><p className="mt-1 text-xs text-muted-foreground">Batches: {data.batchIds.map((id, index) => <span key={id}>{index ? " · " : ""}<Link to="/campaigns/batch/$batchId" params={{ batchId: id }} className="text-brand underline">{id}</Link></span>)}</p></div>{!data.deep || data.deep.kpis.calls === 0 ? <Panel><Empty>No calls yet: calls appear after the next sync</Empty></Panel> : <BatchDeepDive deep={data.deep} />}</section>;
}
