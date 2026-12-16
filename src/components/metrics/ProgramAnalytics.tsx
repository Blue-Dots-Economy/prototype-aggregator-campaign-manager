import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  Legend,
} from "recharts";
import { useProgramAggregates, useKkbDropAnalysis, useDkbDropAnalysis, useFunnelDurations, useKkbCallOutcomes } from "@/programs/useProgramAggregates";
import type { ProgramConfig } from "@/programs/registry";
import { KpiCard } from "@/components/KpiCard";
import {
  KkbOverviewMetrics,
  DkbOverviewMetrics,
  type KkbMetrics,
  type DkbMetrics,
} from "@/components/metrics/program-overviews";
import { Panel } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { NoDataState, LoadingState, ErrorState } from "@/components/EmptyState";
import { DropAnalysisHeatmap } from "@/components/metrics/DropAnalysisHeatmap";
import { NorthStarMetrics } from "@/components/metrics/NorthStarMetrics";
import { NorthStarTrend } from "@/components/metrics/NorthStarTrend";
import { fetchFunnelCallIds, type AggregatePayload } from "@/lib/snapshot.functions";
import { fetchV2SyncStatus } from "@/lib/campaign-v2.functions";
import { fetchAllReviewedCallIds } from "@/lib/review.functions";
import { useAuth } from "@/auth/context";
import type { OverviewFilterValue } from "@/components/metrics/OverviewFilters";
import { TermLabel } from "@/components/explain/TermLabel";
import { useExplain } from "@/components/explain/ExplainContext";


async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

const PIE_COLORS = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
  "var(--color-muted-foreground)",
];

const tooltipStyle = {
  contentStyle: {
    background: "var(--color-card)",
    border: "1px solid var(--color-border)",
    borderRadius: 8,
    fontSize: 12,
  },
} as const;

function PilotEmptyState({ config, data, filters, campaign, onClearFilters }: { config: ProgramConfig; data?: AggregatePayload; filters: OverviewFilterValue; campaign?: string | null; onClearFilters?: () => void }) {
  const fn = useServerFn(fetchV2SyncStatus);
  const sync = useQuery({ queryKey: ["v2-sync-status", config.id], queryFn: () => fn({ data: { program: config.id } }), staleTime: 60_000, retry: 1 });
  const filtered = filters.state !== "all" || !!filters.dateFrom || !!filters.dateTo || filters.channel !== "all" || !!campaign || (config.id !== "dkb" && filters.campaignType !== "all");
  const last = sync.data?.lastSyncedAt ?? data?.lastSyncedAt ?? null;
  const incomplete = !!sync.data?.syncIncomplete || sync.data?.status === "partial" || sync.data?.status === "error" || data?.syncStatus === "partial" || data?.syncStatus === "error";
  const readFailed = !!data?.error || sync.isError;
  const title = readFailed ? "Call data could not be loaded" : filtered ? "No calls match these filters" : incomplete ? "The latest sync is incomplete" : last ? "No call rows in this source" : "No sync has completed";
  const body = readFailed
    ? "The campaign source did not return usable data. Use Refresh to try again; this is a read/sync issue, not a concurrency limit."
    : filtered
      ? "No calls match the selected date, district, campaign, or channel. Clear filters to check the wider dataset."
      : incomplete
        ? "Some source rows could not be imported, so this view can be empty or incomplete. The source pipeline must complete successfully before those rows can appear."
        : last
          ? "The source has synced, but it currently contains no call rows for this program."
          : "There is no completed pipeline sync timestamp for this program yet, so no campaign rows are available here.";
  return <Panel title={title}>
    <div className="space-y-3 py-4 text-sm text-muted-foreground">
      <p>{body}</p>
      {filtered && incomplete && <p className="text-amber-600 dark:text-amber-400">The latest sync is also incomplete, so missing source rows may be contributing.</p>}
      <p className="text-xs">{last ? `Last recorded sync: ${new Date(last).toLocaleString()}.` : "No pipeline sync timestamp is recorded."} Concurrency only allocates calling capacity; it does not create or filter Overview rows.</p>
      {filtered && onClearFilters && <Button variant="outline" size="sm" onClick={onClearFilters}>Clear filters</Button>}
    </div>
  </Panel>;
}

export interface ProgramAnalyticsProps {
  config: ProgramConfig;
  filters: OverviewFilterValue;
  onClearFilters?: () => void;
  /** Exact campaign_type value — scopes the whole view to one campaign. */
  campaign?: string | null;
  /** Replace previous-period baseline with a state-average baseline. */
  comparison?: {
    mode: "state-average";
    region: string | null;          // 'GZB' | 'KA' | null = all
    label: string;                  // e.g. "vs GZB avg"
  };
  /** Campaign Overview V2 pilot wording (gated by the caller). */
  pilot?: boolean;
}

export function ProgramAnalytics({
  config,
  filters,
  onClearFilters,
  campaign,
  comparison,
  pilot,
}: ProgramAnalyticsProps) {
  const isDkb = config.id === "dkb";
  const navigate = useNavigate();
  const scopedFilters = campaign ? { ...filters, campaign } : filters;
  const query = useProgramAggregates(config, scopedFilters);
  const dropAnalysisQuery = useKkbDropAnalysis(isDkb ? undefined : scopedFilters);
  const dkbDropAnalysisQuery = useDkbDropAnalysis(isDkb ? scopedFilters : undefined);
  const durationsQuery = useFunnelDurations(config, scopedFilters);
  const stageDurations = durationsQuery.data ?? {};
  const callOutcomes = useKkbCallOutcomes(scopedFilters, !isDkb);
  const data = query.data;

  // Previous-period baseline (default behavior, used only when no comparison override).
  const prevFilters = (() => {
    if (comparison) return null;
    if (!filters.dateFrom || !filters.dateTo) return null;
    const from = new Date(filters.dateFrom);
    const to = new Date(filters.dateTo);
    const dayMs = 24 * 60 * 60 * 1000;
    const len = Math.max(1, Math.round((to.getTime() - from.getTime()) / dayMs) + 1);
    const prevTo = new Date(from.getTime() - dayMs);
    const prevFrom = new Date(prevTo.getTime() - (len - 1) * dayMs);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    return {
      state: filters.state,
      dateFrom: iso(prevFrom),
      dateTo: iso(prevTo),
      campaignType: filters.campaignType,
      campaign: campaign ?? null,
      channel: filters.channel,
    };
  })();
  const prevQuery = useProgramAggregates(
    config,
    prevFilters ?? {
      state: filters.state,
      dateFrom: null,
      dateTo: null,
      campaignType: filters.campaignType,
      campaign: campaign ?? null,
      channel: filters.channel,
    },
  );

  // State-average baseline (Campaign Review).
  const stateAvgFilters = comparison
    ? {
        state: comparison.region ?? "all",
        dateFrom: null,
        dateTo: null,
        campaignType: "all",
        channel: filters.channel,
      }
    : { state: "all", dateFrom: null, dateTo: null, campaignType: "all", channel: filters.channel };
  // Only needed for a Campaign Review comparison; otherwise it is never read.
  const stateAvgQuery = useProgramAggregates(config, stateAvgFilters, !!comparison);

  const prevMetrics = comparison
    ? stateAvgQuery.data?.metrics
    : prevFilters
    ? prevQuery.data?.metrics
    : undefined;
  const comparisonQuery = comparison ? stateAvgQuery : prevFilters ? prevQuery : null;

  const perDay = data?.aggregates?.perDay ?? [];
  const perDayRollup = useMemo(() => {
    const m = new Map<string, { day: string; date: string; label: string; rows: number; answered: number; engaged: number; converted: number; new_jobs: number; high_intent: number }>();
    for (const p of perDay) {
      const key = p.date || p.day;
      const cur = m.get(key) ?? { day: p.day, date: p.date, label: p.date || p.day, rows: 0, answered: 0, engaged: 0, converted: 0, new_jobs: 0, high_intent: 0 };
      cur.rows += p.rows; cur.answered += p.answered; cur.engaged += p.engaged;
      cur.converted += p.converted; cur.new_jobs += p.new_jobs; cur.high_intent += p.high_intent;
      m.set(key, cur);
    }
    return [...m.values()].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  }, [perDay]);

  const fetchIds = useServerFn(fetchFunnelCallIds);
  const fetchAllReviewed = useServerFn(fetchAllReviewedCallIds);
  const { session } = useAuth();
  const explain = useExplain();

  if (query.isLoading && !data) return <LoadingState />;
  if (query.isError || data?.error) {
    return <ErrorState title="Call data could not be loaded" message="The campaign data is unavailable. Please try again." onRetry={() => void query.refetch()} />;
  }

  const hasActiveFilters =
    filters.state !== "all" ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    (!isDkb && filters.campaignType !== "all");
  const isEmpty = !data || data.source === "empty" || data.totalRows === 0;
  if (isEmpty) {
    const reason =
      data?.emptyReason ?? (hasActiveFilters ? "no_results" : "no_connections");
    if (pilot) return <PilotEmptyState config={config} data={data} filters={filters} campaign={campaign} onClearFilters={onClearFilters} />;
    return (
      <NoDataState
        reason={reason}
        onClearFilters={hasActiveFilters ? onClearFilters : undefined}
      />
    );
  }

  const { kpis, intents, regions, phases, jobStatus, outcomes, dkbIntents } =
    data.aggregates;
  const metrics = data.metrics ?? {};
  const hasMetrics = Object.keys(metrics).length > 0;
  const prevKpis = comparison
    ? stateAvgQuery.data?.aggregates?.kpis
    : prevFilters
    ? prevQuery.data?.aggregates?.kpis
    : undefined;

  // The baseline query has no date limit, so say "all-time", not "avg".
  const comparisonLabel = comparison ? (explain ? `vs ${comparison.region ?? "all regions"} all-time` : `vs ${comparison.label} avg`) : undefined;

  const handleStageClick = async (stage: string, action: "copy" | "review") => {
    if (action === "review" && (session?.email ?? "").toLowerCase() === "admin@bluedots.com") {
      toast.error("Reviewing is disabled for the shared admin account.", {
        description: "Sign in with your own email to review calls.",
      });
      return;
    }
    let ids: string[] = [];
    try {
      const res = await fetchIds({
        data: {
          program: config.id,
          state: filters.state,
          dateFrom: filters.dateFrom,
          dateTo: filters.dateTo,
          campaignType: filters.campaignType,
          campaign: campaign ?? null,
          stage,
          channel: filters.channel,
        },
      });
      ids = res?.ids ?? [];
    } catch {
      toast.error("Couldn't fetch call IDs");
      return;
    }
    if (!ids.length) {
      toast.message("No call IDs for this stage");
      return;
    }
    if (action === "review") {
      let queue = ids;
      try {
        const reviewed = await fetchAllReviewed({ data: { program: config.id as "kkb" | "dkb" } });
        const done = new Set(reviewed);
        const remaining = ids.filter((id) => !done.has(id));
        if (remaining.length === 0) {
          toast.success(`All ${ids.length.toLocaleString()} call${ids.length === 1 ? "" : "s"} in this cohort have already been reviewed`);
          return;
        }
        queue = remaining;
      } catch { /* if the lookup fails, fall back to the full cohort */ }
      const skipped = ids.length - queue.length;
      try { window.sessionStorage.setItem("bulk_review_queue", JSON.stringify(queue)); } catch { /* ignore */ }
      toast.success(
        `Reviewing ${queue.length.toLocaleString()} call${queue.length === 1 ? "" : "s"}`,
        skipped > 0 ? { description: `Resuming — ${skipped.toLocaleString()} already reviewed are skipped.` } : undefined,
      );
      navigate({ to: "/review/$callId", params: { callId: queue[0] }, search: { bulk: "1" } });
      return;
    }
    const ok = await copyText(ids.join(", "));
    if (ok) {
      toast.success(
        `Copied ${ids.length.toLocaleString()} call ID${ids.length === 1 ? "" : "s"}`,
        { description: "Paste into the Review hub search, or use “Review Calls” to open them directly." },
      );
    } else {
      toast.error("Couldn't copy to clipboard");
    }
  };

  return (
    <div className="space-y-6">
      {data.missingSource && <div role="alert" className="rounded-md border border-amber-500/30 px-3 py-2 text-sm text-muted-foreground">{data.missingSource} calls could not be loaded, so these totals leave them out. Refresh to try again.</div>}
      {comparisonQuery && (comparisonQuery.isError || comparisonQuery.data?.error) && <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 px-3 py-2 text-sm text-muted-foreground"><span>The comparison period could not be loaded; current results are still shown.</span><Button size="sm" variant="outline" onClick={() => void comparisonQuery.refetch()}>Retry</Button></div>}
      {campaign && config.id === "kkb" && (
        <div className="flex justify-end">
          <NorthStarMetrics program={config.id} m={metrics as unknown as Record<string, number>} />
        </div>
      )}
      {comparison && (
        <div className="text-xs text-muted-foreground">
          {explain ? (
            <TermLabel id="region-baseline">
              Arrows compare with <span className="font-medium text-foreground">{comparison.region ?? "all regions"}, all dates</span>
            </TermLabel>
          ) : (
            <>Compared to <span className="font-medium text-foreground">{comparison.label} average</span></>
          )}
        </div>
      )}
      {hasMetrics ? (
        isDkb ? (
          <DkbOverviewMetrics
            m={metrics as unknown as DkbMetrics}
            previous={prevMetrics as unknown as DkbMetrics | undefined}
            perDay={perDayRollup}
            comparisonLabel={comparisonLabel}
            onFunnelStageClick={handleStageClick}
            stageDurations={stageDurations}
            pilot={pilot}
          />
        ) : (
          <KkbOverviewMetrics
            m={metrics as unknown as KkbMetrics}
            previous={prevMetrics as unknown as KkbMetrics | undefined}
            perDay={perDayRollup}
            comparisonLabel={comparisonLabel}
            onFunnelStageClick={handleStageClick}
            stageDurations={stageDurations}
            callOutcomes={callOutcomes.data ?? []}
          />
        )
      ) : (
        <div className={`grid gap-4 grid-cols-2 ${isDkb ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}>
          {config.kpis.map((def) => (
            <KpiCard
              key={def.key}
              def={def}
              value={kpis[def.key] ?? 0}
              previous={prevKpis ? prevKpis[def.key] ?? null : null}
            />
          ))}
        </div>
      )}

      {!isDkb && callOutcomes.isError && <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 px-3 py-2 text-sm text-muted-foreground"><span>Call outcomes could not be loaded.</span><Button size="sm" variant="outline" onClick={() => void callOutcomes.refetch()}>Retry</Button></div>}
      {!isDkb && <NorthStarTrend program={config.id} campaigns={perDay} />}



      {isDkb ? (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel
              className="lg:col-span-2"
              title="Performance by day"
              term="daily-performance"
              description="Calls, answered and new jobs posted per campaign day"
            >
              <div className="h-72">
                <ResponsiveContainer>
                  <LineChart data={perDayRollup} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />

                    <YAxis tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                    <Tooltip {...tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="rows" name="calls" stroke="var(--color-chart-1)" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="answered" stroke="var(--color-chart-2)" strokeWidth={2} strokeDasharray="6 3" dot={false} />
                    <Line type="monotone" dataKey="new_jobs" name="new jobs" stroke="var(--color-chart-3)" strokeWidth={2} strokeDasharray="2 2" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Phases reached" description="How deep the conversation got" term="dkb-phases">
              <div className="h-72">
                {phases.some((p) => p.count > 0) ? (
                  <ResponsiveContainer>
                    <BarChart data={phases} layout="vertical" margin={{ top: 10, right: 16, left: 10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                      <YAxis dataKey="phase" type="category" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" width={90} />
                      <Tooltip {...tooltipStyle} />
                      <Bar dataKey="count" fill="var(--color-chart-2)" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No phase data captured for this period yet.
                  </div>
                )}
              </div>
            </Panel>
          </div>

          <Panel
            title="Drop analysis — where providers drop off and why"
            term="drop-analysis"
            description="Normalized drop reasons across each conversation phase. Click a row to see the raw reasons inside it."
          >
            <DropAnalysisHeatmap data={dkbDropAnalysisQuery.data} error={dkbDropAnalysisQuery.isError} onRetry={() => void dkbDropAnalysisQuery.refetch()} />
          </Panel>



          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Job status" description={explain ? "Verification outcome per call" : "Verification outcome per posting"} term="dkb-job-status">
              <div className="h-64">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={jobStatus} dataKey="count" nameKey="status" innerRadius={45} outerRadius={80} paddingAngle={2}>
                      {jobStatus.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip {...tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Call outcome" description="How calls ended" term="call-outcomes">
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart data={outcomes} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                    <XAxis dataKey="outcome" tick={{ fontSize: 10 }} stroke="var(--color-muted-foreground)" interval={0} angle={-15} textAnchor="end" height={50} />
                    <YAxis tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                    <Tooltip {...tooltipStyle} />
                    <Bar dataKey="count" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Intent distribution" description="0–10 score from voice agent" term="intent-distribution">
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart data={dkbIntents} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                    <XAxis dataKey="score" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                    <YAxis tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                    <Tooltip {...tooltipStyle} />
                    <Bar dataKey="count" fill="var(--color-chart-3)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-4">
            <Panel
              title="Campaign performance"
              term="daily-performance"
              description="Answered, engaged and converted by campaign day (% of total calls)"
            >
              <div className="h-72">
                <ResponsiveContainer>
                  <LineChart
                    data={perDayRollup.map((d) => ({
                      label: d.label,
                      answered: d.rows > 0 ? Math.round((d.answered / d.rows) * 1000) / 10 : 0,
                      engaged: d.rows > 0 ? Math.round((d.engaged / d.rows) * 1000) / 10 : 0,
                      converted: d.rows > 0 ? Math.round((d.converted / d.rows) * 1000) / 10 : 0,
                    }))}
                    margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                    <YAxis tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" unit="%" />
                    <Tooltip
                      {...tooltipStyle}
                      formatter={(value: number) => [`${value}%`, ""]}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="answered" stroke="var(--color-chart-1)" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="engaged" stroke="var(--color-chart-2)" strokeWidth={2} strokeDasharray="6 3" dot={false} />
                    <Line type="monotone" dataKey="converted" name={config.successMetric} stroke="var(--color-chart-3)" strokeWidth={2} strokeDasharray="2 2" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Drop analysis — where seekers drop off and why"
              term="drop-analysis"
              description="Normalized drop reasons across each conversation phase. Click a row to see the raw reasons inside it."
            >
              <DropAnalysisHeatmap data={dropAnalysisQuery.data} error={dropAnalysisQuery.isError} onRetry={() => void dropAnalysisQuery.refetch()} />
            </Panel>
          </div>


          <div className="grid gap-4 lg:grid-cols-3">
            <Panel className="lg:col-span-2" title="Intent score distribution" description={explain ? "All calls with a score of 1–10, bucketed" : "Engaged callers only (score 1–10), bucketed"} term="intent-distribution">
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart
                    data={(() => {
                      const buckets = [
                        { range: "Low (1–4)", count: 0 },
                        { range: "Medium (5–7)", count: 0 },
                        { range: "High (8–10)", count: 0 },
                      ];
                      for (const r of intents as Array<{ score: number | string; count: number }>) {
                        const s = Number(r.score);
                        if (!Number.isFinite(s) || s <= 0) continue;
                        if (s <= 4) buckets[0].count += r.count;
                        else if (s <= 7) buckets[1].count += r.count;
                        else if (s <= 10) buckets[2].count += r.count;
                      }
                      return buckets;
                    })()}
                    margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                    <XAxis dataKey="range" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                    <YAxis tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                    <Tooltip {...tooltipStyle} />
                    <Bar dataKey="count" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Region split" description={explain ? "By campaign city (KA = Hubli-Dharwad, GZB = Ghaziabad)" : "KA vs GZB"} term="region-split">
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart data={regions} layout="vertical" margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                    <YAxis dataKey="region" type="category" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                    <Tooltip {...tooltipStyle} />
                    <Bar dataKey="count" fill="var(--color-chart-2)" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
