// Pilot Campaign page: bluedotsdashboard's single-campaign page (breadcrumb, title + stage, plan &
// schedule facts, KPI strip, pill nav, who we reached, why calls ended, calls per day) on this
// app's data. Read-only. Per-call sections (retries, hours, per-bot, end stages, peers) need the
// Raya call copy, which is empty here, so they show one muted panel instead of numbers.
import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/explain/PageHeader";
import { Panel } from "@/components/Panel";
import { ErrorState, LoadingState } from "@/components/EmptyState";
import { HubliUnavailableNotice } from "@/components/HubliUnavailableNotice";
import { MetricCard } from "@/components/metrics/MetricCard";
import { CampaignVerdict } from "@/components/campaigns/CampaignVerdict";
import { CampaignVerdictDkb } from "@/components/campaigns/CampaignVerdictDkb";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { callsPerDay, findCampaign, formatSchedule, funnel, type CampaignRow, fmtDay, fmtInt, fmtPct } from "@/lib/pilot-campaigns";
import { applicationsOf, num, ratio } from "@/lib/results-home";
import type { AggregatePayload } from "@/lib/snapshot.functions";
import { useProgram } from "@/programs/context";
import { registry, type ProgramConfig, type ProgramId } from "@/programs/registry";
import { useProgramAggregates } from "@/programs/useProgramAggregates";
import { usePilotCampaignRows } from "./hooks";
import { Section, StageBadge } from "./parts";

const tooltipStyle = { contentStyle: { background: "var(--color-card)", border: "1px solid var(--color-border)", borderRadius: 8, fontSize: 12 } } as const;
const RAYA_NOTE = "Needs the Raya call copy, which is empty in this project.";

export function PilotCampaignPage({ campaign, date, program, region, channel, row }: { campaign: string; date?: string; program?: ProgramId; region?: string; channel?: "inbound" | "outbound"; row?: string }) {
  const ctx = useProgram();
  const config = registry[program ?? ctx.programId];
  const { rows, loading, error, refetch, kaUnavailable, requestsLoading, requestsError } = usePilotCampaignRows(config);
  const c = findCampaign(rows, campaign, date, region, row);
  const result = c?.result ?? null;
  const agg = useProgramAggregates(
    config,
    {
      campaign: result?.campaignType ?? null,
      dateFrom: result?.campaignDate ?? null,
      dateTo: result?.campaignDate ?? null,
      // One city's row: without its state the totals would add the other city's same-day run.
      state: result?.region === "KA" || result?.region === "GZB" ? result.region : "all",
      channel: channel ?? "all",
    },
    !!result,
  );

  useEffect(() => {
    if (c) document.title = `${c.name} | Blue Dots Dashboard`;
  }, [c]);

  // A planned campaign exists only in the requests, so wait for them before saying "not found".
  if (loading || (!c && requestsLoading)) return <LoadingState />;
  if (error) return <ErrorState title="Campaign could not be loaded" message="The campaign list is unavailable. Please try again." onRetry={refetch} />;
  if (!c) {
    return (
      <div className="space-y-4">
        <Crumbs label="Not found" />
        {kaUnavailable ? <HubliUnavailableNotice /> : null}
        {requestsError ? <ErrorState title="Planned campaigns could not be loaded" message="This campaign may be one of them. Please try again." onRetry={refetch} /> : null}
        <Panel>
          <div className="py-8 text-center space-y-2">
            <p className="text-sm font-medium">Campaign not found</p>
            <p className="text-xs text-muted-foreground">It may belong to the other program, or not be in the list yet.</p>
            <Link to="/results/campaigns" className="text-sm text-primary hover:underline">All campaigns</Link>
          </div>
        </Panel>
      </div>
    );
  }

  const q = c.request;
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Crumbs label={c.day ? fmtDay(c.day) : "Campaign"} />
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="break-all">{c.name}</span>
              <StageBadge stage={c.stage} />
            </span>
          }
          purpose={[
            q?.agent_name ?? c.live?.agentName,
            c.contacts != null ? `${fmtInt(c.contacts)} contacts` : null,
            c.region,
            channel ? `${channel} calls only` : null,
            c.live ? `Raya batch ${c.live.batchId}` : q?.batch_id ? `Raya batch ${q.batch_id}` : null,
          ].filter(Boolean).join(" · ") || config.label}
          sources={result ? ["snapshot"] : c.live ? ["raya"] : undefined}
        />
      </div>

      {q ? (
        <Panel title="Plan & schedule">
          <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
            <Facts rows={[
              ["Day", [q.campaign_day, fmtDay(q.campaign_date)].filter((s) => s && s !== "—").join(" · ") || "—"],
              ["City", q.city_campaign ?? q.region ?? "—"],
              ["Language", q.language ?? "—"],
              ["Contacts", fmtInt(q.contact_count)],
              ["Who to call", q.cohort_intent ?? "—"],
            ]} />
            <Facts rows={[
              ["Window", formatSchedule(q.schedule)],
              ["Retries", q.max_retries != null ? `${q.max_retries}${q.retry_after_hrs != null ? `, every ${q.retry_after_hrs} h` : ""}` : "—"],
              ["Concurrency", q.concurrency != null ? String(q.concurrency) : "—"],
              ["Requested by", q.requested_by ?? "—"],
              ...(q.decline_reason ? [["Declined", q.decline_reason] as [string, string]] : []),
              ...(q.note ? [["Note", q.note] as [string, string]] : []),
            ]} />
          </div>
        </Panel>
      ) : null}

      {c.live && !result ? <LiveProgress c={c} /> : null}

      {result ? (
        agg.isError || agg.data?.error ? (
          <ErrorState title="Results could not be loaded" message={agg.data?.error ?? "Please try again."} onRetry={() => void agg.refetch()} />
        ) : !agg.data || agg.isPlaceholderData ? (
          <div className="space-y-4" role="status" aria-busy="true" aria-label="Loading results">
            <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
            <Skeleton className="h-80 rounded-xl" />
          </div>
        ) : (
          <Results config={config} c={c} data={agg.data} channel={channel} />
        )
      ) : !c.live ? (
        <Panel>
          <p className="py-6 text-center text-sm text-muted-foreground">
            No results yet. Results appear here once this campaign's calls are in the synced campaign data.
          </p>
        </Panel>
      ) : null}
    </div>
  );
}

function Crumbs({ label }: { label: string }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-muted-foreground">
      <Link to="/results/campaigns" className="hover:underline">Campaigns</Link>
      <ChevronRight className="h-3 w-3" aria-hidden />
      <span className="truncate" aria-current="page">{label}</span>
    </nav>
  );
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-y-1 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="whitespace-pre-wrap break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function LiveProgress({ c }: { c: CampaignRow }) {
  const b = c.live!;
  const p = b.total > 0 ? Math.round((b.dialed / b.total) * 100) : 0;
  return (
    <Panel title="Live in Raya" description="Counts from Raya's batch list when this page loaded. Results appear after the campaign data syncs.">
      <Progress value={p} className="h-2" />
      <p className="mt-2 text-xs text-muted-foreground tabular-nums">
        {b.estimated && b.dialed === 0 ? "No counts from Raya yet" : `${fmtInt(b.dialed)} / ${b.total ? fmtInt(b.total) : "?"} dialed · ${fmtInt(b.pickedUp)} picked up · ${fmtInt(b.pending)} pending`}
      </p>
    </Panel>
  );
}

function Results({ config, c, data, channel }: { config: ProgramConfig; c: CampaignRow; data: AggregatePayload; channel?: "inbound" | "outbound" }) {
  const m = data.metrics;
  const dkb = config.id === "dkb";
  const days = callsPerDay(data.aggregates.perDay);
  const perDay = data.aggregates.perDay.slice().sort((a, b) => (a.date || a.day || "").localeCompare(b.date || b.day || ""));
  const spark = (f: (r: (typeof perDay)[number]) => number) => (perDay.length >= 2 ? perDay.map(f) : undefined);
  const calls = num(m, "totalCalls");
  const answered = num(m, "answeredCalls");
  const connect = ratio(answered, calls);
  const apps = applicationsOf(m);
  const f = funnel(dkb
    ? [
        { label: "On the list", value: calls },
        { label: "Answered", value: answered },
        { label: "Productive", value: num(m, "productiveCalls") },
      ]
    : [
        { label: "On the list", value: num(m, "seekers") },
        { label: "Answered", value: num(m, "answeredSeekers") },
        { label: "Engaged", value: num(m, "engagedSeekers") },
        { label: "Shown jobs", value: num(m, "jobsShownSeekers") },
        { label: "High intent", value: num(m, "highIntentSeekers") },
        { label: "Applied", value: num(m, "appliedSeekers") },
      ]);
  const drops = data.aggregates.drops.slice().sort((a, b) => b.count - a.count).slice(0, 10);
  const dropTotal = data.aggregates.drops.reduce((s, r) => s + r.count, 0);
  const parts = [
    { id: "reach", label: "Who we reached" },
    { id: "why-ended", label: "Why calls ended" },
    { id: "per-day", label: "Calls per day" },
    { id: "per-call", label: "Per-call detail" },
  ];

  return (
    <>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <MetricCard label="Calls" value={calls} sub={`${days.length} calling day${days.length === 1 ? "" : "s"}`} />
        <MetricCard label="Connect rate" value={connect == null ? "—" : connect * 100} format="percent" sub={dkb ? `${fmtInt(answered)} answered of all rows, dialled or not` : `${fmtInt(answered)} answered of calls dialled`} />
        {dkb ? (
          <>
            <MetricCard label="Productive calls" value={num(m, "productiveCalls")} sub={`${fmtPct(num(m, "productiveCalls"), calls)} of calls`} />
            <MetricCard label="Employers who posted jobs" value={num(m, "newJobsPosted")} />
            <MetricCard label="New openings" value={num(m, "newOpenings")} />
          </>
        ) : (
          <>
            <MetricCard label="Engaged" value={num(m, "engagedSeekers")} trend={spark((r) => r.engaged)} sub={`${fmtPct(num(m, "engagedSeekers"), num(m, "answeredSeekers"))} of answered people`} />
            <MetricCard label="Applied" value={num(m, "appliedSeekers")} trend={spark((r) => r.converted)} sub={apps == null ? "Applications not reported" : `${fmtInt(apps)} applications`} />
            <MetricCard label="High intent" value={num(m, "highIntentSeekers")} trend={spark((r) => r.high_intent)} />
          </>
        )}
      </div>

      <nav aria-label="On this page" className="flex flex-wrap gap-2 text-sm">
        {parts.map((p, n) => (
          <a key={p.id} href={`#${p.id}`} className="rounded-full border px-3 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
            {n + 1}. {p.label}
          </a>
        ))}
      </nav>

      <Section id="reach" title="Who we reached" description={dkb ? "Rows, from every contact on the sheet (dialled or not) to a productive call." : "People, not calls: each person counts once however often they were dialled. On the list includes people not dialled yet. Steps after Engaged are not nested, so one can be bigger than the step before."}>
        <Panel title={dkb ? "Funnel in calls" : "Funnel in people"}>
          {f.biggest ? (
            <p className="mb-3 rounded-md bg-muted px-3 py-2 text-sm text-foreground">
              Biggest drop: <strong>{f.biggest.label.toLowerCase()}</strong>. {fmtInt(f.biggest.lost)} ({((f.biggest.lostShare ?? 0) * 100).toFixed(0)}% of the step before) were lost here.
            </p>
          ) : null}
          <ol className="space-y-4">
            {f.steps.map((s) => (
              <li key={s.label}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium text-foreground">{s.label}</span>
                  <span className="tabular-nums font-semibold text-foreground">{fmtInt(s.value)}</span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-chart-1" style={{ width: `${Math.min(100, ((s.value ?? 0) / Math.max(1, f.steps[0].value ?? 1)) * 100)}%` }} />
                </div>
                {s.lost ? (
                  <p className="mt-1 text-xs font-medium text-destructive">{`−${fmtInt(s.lost)} (${((s.lostShare ?? 0) * 100).toFixed(0)}%)`}</p>
                ) : null}
              </li>
            ))}
          </ol>
        </Panel>
      </Section>

      <Section id="why-ended" title="Why calls ended" description="Drop reasons the bot recorded, then where this campaign lost people against its region.">
        <Panel title="Drop reasons">
          {drops.length === 0 ? <p className="text-sm text-muted-foreground">No drop reasons recorded for this campaign.</p> : (
            <ul className="space-y-2">
              {drops.map((r) => (
                <li key={r.reason} className="space-y-1">
                  <div className="flex justify-between gap-3 text-sm"><span>{r.reason}</span><span className="tabular-nums">{fmtInt(r.count)} <span className="text-xs text-muted-foreground">{fmtPct(r.count, dropTotal)}</span></span></div>
                  <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-chart-5" style={{ width: `${dropTotal ? (r.count / dropTotal) * 100 : 0}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        {dkb ? (
          <CampaignVerdictDkb config={config} campaign={c.result!.campaignType} region={c.region} filters={{ dateFrom: c.day, dateTo: c.day, channel }} />
        ) : (
          <CampaignVerdict config={config} campaign={c.result!.campaignType} region={c.region} filters={{ dateFrom: c.day, dateTo: c.day, channel }} />
        )}
      </Section>

      <Section id="per-day" title="Calls per day" description="Rows uploaded for each calling day: answered, and the rest (unanswered or not yet dialled).">
        <Panel>
          {days.length === 0 ? <p className="text-sm text-muted-foreground">No calls by day for this campaign.</p> : (
            <div className="h-64" aria-hidden>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={days.map((d) => ({ ...d, day: fmtDay(d.date) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" width={48} />
                  <Tooltip {...tooltipStyle} formatter={(v: number) => fmtInt(v)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Answered" stackId="calls" fill="var(--color-chart-1)" />
                  <Bar dataKey="Unanswered" name="Unanswered or not dialled" stackId="calls" fill="var(--color-muted)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="sr-only">{days.map((d) => `${fmtDay(d.date)}: ${d.Answered} answered, ${d.Unanswered} unanswered or not dialled.`).join(" ")}</p>
        </Panel>
      </Section>

      <Section id="per-call" title="Per-call detail" description="Retries, calls by hour, results by bot, how far answered calls got, and the same bot's other campaigns.">
        <Panel className="bg-muted/30">
          <p className="text-sm text-muted-foreground">{RAYA_NOTE}</p>
        </Panel>
      </Section>
    </>
  );
}
