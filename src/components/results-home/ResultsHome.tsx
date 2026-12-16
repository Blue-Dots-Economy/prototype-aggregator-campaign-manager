// Pilot Results page: the bluedotsdashboard Results layout (headline numbers, daily trend, what
// moved, recent campaigns, cities, one panel per bot program, why calls ended) on the same
// campaign data as Campaign Overview. Location captured and per-bot tables need the Raya call
// copy, which is empty in this project, so they are left out.
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Panel } from "@/components/Panel";
import { MetricCard } from "@/components/metrics/MetricCard";
import { OverviewFilters, type OverviewFilterValue } from "@/components/metrics/OverviewFilters";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { registry } from "@/programs/registry";
import { useCampaignList, useProgramAggregates, type OverviewFilters as Filters } from "@/programs/useProgramAggregates";
import type { AggregatePayload } from "@/lib/snapshot.functions";
import {
  countsOf, dailyOf, lastDays, movedRows, num, pctChange, pointsChange, previousRange, ratio, recentCampaigns,
  type DayPoint, type Program, type Range,
} from "@/lib/results-home";

const fmtInt = (n: number) => Math.round(n).toLocaleString("en-IN");
const fmtPct = (r: number | null) => (r == null ? "–" : `${(r * 100).toFixed(1)}%`);
const fmtPts = (p: number | null) => (p == null ? "" : `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(1)} pts`);
const fmtDelta = (p: number | null) => (p == null ? "–" : `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(0)}%`);
const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const CITY = { GZB: "Ghaziabad", KA: "Hubli-Dharwad" } as const;
const COLORS = { calls: "var(--color-chart-1)", answered: "var(--color-chart-2)", engaged: "var(--color-chart-3)", applied: "var(--color-chart-4)" };
const tooltipStyle = { contentStyle: { background: "var(--color-card)", border: "1px solid var(--color-border)", borderRadius: 8, fontSize: 12 } } as const;

const DEFAULT_DAYS = 30;
const blank = (): OverviewFilterValue => ({ state: "all", dateFrom: null, dateTo: null, campaignType: "all", channel: "all" });

function useScope(filters: Filters, enabled = true) {
  const kkb = useProgramAggregates(registry.kkb, filters, enabled);
  const dkb = useProgramAggregates(registry.dkb, filters, enabled);
  return { kkb, dkb, data: { kkb: kkb.data, dkb: dkb.data } as Partial<Record<Program, AggregatePayload>> };
}

export function ResultsHome() {
  const [value, setValue] = useState<OverviewFilterValue>(blank);
  const range: Range = value.dateFrom && value.dateTo ? { from: value.dateFrom, to: value.dateTo } : lastDays(DEFAULT_DAYS);
  const prev = previousRange(range);
  const base = { state: value.state, channel: value.channel, campaignType: "all" };
  const now = useScope({ ...base, dateFrom: range.from, dateTo: range.to });
  const before = useScope({ ...base, dateFrom: prev.from, dateTo: prev.to });
  const allCities = value.state === "all";
  const gzb = useScope({ ...base, state: "GZB", dateFrom: range.from, dateTo: range.to }, allCities);
  const ka = useScope({ ...base, state: "KA", dateFrom: range.from, dateTo: range.to }, allCities);
  const listFilters = { state: value.state, channel: value.channel, dateFrom: range.from, dateTo: range.to };
  const kkbList = useCampaignList(registry.kkb, listFilters);
  const dkbList = useCampaignList(registry.dkb, listFilters);

  const loading = !now.kkb.data || !now.dkb.data;
  const failed = [now.kkb, now.dkb].find((q) => q.isError || q.data?.error);
  const updating = [now.kkb, now.dkb, before.kkb, before.dkb].some((q) => q.isFetching);
  const missing = [now.kkb.data?.missingSource, now.dkb.data?.missingSource].find(Boolean);
  const k = now.data.kkb?.metrics; const d = now.data.dkb?.metrics;
  const calls = num(k, "totalCalls") + num(d, "totalCalls");

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Results</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {fmtDate(range.from)} – {fmtDate(range.to)}, IST{allCities ? "" : `, ${CITY[value.state as "GZB" | "KA"]}`}. KKB and DKB calls from the campaign data behind Campaign Overview.
              Changes compare with {fmtDate(prev.from)} – {fmtDate(prev.to)}.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {updating && !loading ? <span className="text-xs text-muted-foreground" aria-live="polite">Updating…</span> : null}
            <Button asChild variant="outline" size="sm"><Link to="/campaigns">Campaigns</Link></Button>
          </div>
        </div>
        <OverviewFilters value={value} onChange={setValue} showChannel />
      </div>

      {missing ? (
        <Alert><AlertDescription>{missing} calls could not be loaded, so these totals leave them out. Refresh to try again.</AlertDescription></Alert>
      ) : null}

      {failed ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-3">
            <span>Results could not load: {failed.data?.error ?? (failed.error as Error | null)?.message ?? "unknown error"}</span>
            <Button size="sm" variant="outline" onClick={() => { now.kkb.refetch(); now.dkb.refetch(); }}>Try again</Button>
          </AlertDescription>
        </Alert>
      ) : loading ? (
        <Skeletons />
      ) : calls === 0 ? (
        <Panel>
          <div className="py-10 text-center space-y-3">
            <p className="text-sm font-medium">No calls match these filters</p>
            <p className="text-xs text-muted-foreground">Widen the date range or clear the filters.</p>
            <Button size="sm" variant="outline" onClick={() => setValue(blank())}>Clear filters</Button>
          </div>
        </Panel>
      ) : (
        <>
          <KpiRow now={now.data} prev={before.data} daily={dailyOf([now.data.kkb, now.data.dkb])} />
          <DailyChart daily={dailyOf([now.data.kkb, now.data.dkb])} />
          <WhatMoved now={now.data} prev={before.data} ready={!!before.kkb.data && !!before.dkb.data} />
          <RecentCampaigns rows={recentCampaigns({ kkb: kkbList.data, dkb: dkbList.data })} loading={kkbList.isLoading || dkbList.isLoading} />
          {allCities ? <CitySplit gzb={gzb.data} ka={ka.data} loading={!gzb.kkb.data || !ka.kkb.data} /> : null}
          <BotResults kkb={now.data.kkb} dkb={now.data.dkb} />
          <CountList
            title="Why calls ended"
            description="Drop reasons on calls that did not finish, both programs."
            rows={countsOf([now.data.kkb?.aggregates.drops ?? [], now.data.dkb?.aggregates.drops ?? []], (r) => r.reason, (r) => r.count)}
          />
        </>
      )}
    </div>
  );
}

function Skeletons() {
  return (
    <div className="space-y-5" role="status" aria-busy="true" aria-label="Loading results">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
      <Skeleton className="h-80 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}

function KpiRow({ now, prev, daily }: { now: Partial<Record<Program, AggregatePayload>>; prev: Partial<Record<Program, AggregatePayload>>; daily: DayPoint[] }) {
  const k = now.kkb?.metrics; const d = now.dkb?.metrics;
  const pk = prev.kkb?.metrics; const pd = prev.dkb?.metrics;
  const hasPrev = !!(pk || pd);
  const calls = num(k, "totalCalls") + num(d, "totalCalls");
  const answered = num(k, "answeredCalls") + num(d, "answeredCalls");
  const pCalls = num(pk, "totalCalls") + num(pd, "totalCalls");
  const pAnswered = num(pk, "answeredCalls") + num(pd, "answeredCalls");
  const connect = ratio(answered, calls); const pConnect = hasPrev ? ratio(pAnswered, pCalls) : null;
  const engaged = ratio(num(k, "engagedCalls"), num(k, "answeredCalls"));
  const pEngaged = hasPrev ? ratio(num(pk, "engagedCalls"), num(pk, "answeredCalls")) : null;
  const conv = ratio(num(k, "appliedSeekers"), num(k, "answeredSeekers"));
  const pConv = hasPrev ? ratio(num(pk, "appliedSeekers"), num(pk, "answeredSeekers")) : null;
  const cmp = (p: number) => (hasPrev ? p : null);
  const spark = (f: (x: DayPoint) => number) => (daily.length >= 4 ? daily.map(f) : undefined);
  const rateSub = (main: string, c: number | null, p: number | null) => {
    const pts = pointsChange(c, p);
    return pts == null ? main : `${main} · ${fmtPts(pts)} vs previous`;
  };
  return (
    <div className="grid gap-3 grid-cols-2 lg:grid-cols-3">
      <MetricCard label="Calls" value={calls} previous={cmp(pCalls)} trend={spark((x) => x.calls)}
        sub={hasPrev ? undefined : `${fmtInt(num(k, "seekers"))} job seekers called (KKB)`} comparisonLabel="previous period" />
      <MetricCard label="Connect rate" value={fmtPct(connect)} trend={spark((x) => (x.calls ? x.answered / x.calls : 0))}
        sub={rateSub(`${fmtInt(answered)} of ${fmtInt(calls)} answered, avg talk ${num(k, "avgDuration").toFixed(0)} s (KKB)`, connect, pConnect)} />
      <MetricCard label="Engaged rate (job seekers)" value={fmtPct(engaged)}
        sub={engaged == null ? "No KKB calls answered" : rateSub(`${fmtInt(num(k, "engagedCalls"))} of ${fmtInt(num(k, "answeredCalls"))} answered KKB calls`, engaged, pEngaged)} />
      <MetricCard label="Applications (job seekers)" value={num(k, "applicationsTotal")} previous={cmp(num(pk, "applicationsTotal"))}
        trend={spark((x) => x.applied)} comparisonLabel="previous period" />
      <MetricCard label="Conversion rate" value={fmtPct(conv)}
        sub={conv == null ? "No KKB seekers answered" : rateSub(`${fmtInt(num(k, "appliedSeekers"))} of ${fmtInt(num(k, "answeredSeekers"))} answered seekers applied`, conv, pConv)} />
      <MetricCard label="Jobs posted (DKB)" value={num(d, "newJobsPosted")} previous={cmp(num(pd, "newJobsPosted"))}
        comparisonLabel="previous period" />
    </div>
  );
}

function DailyChart({ daily }: { daily: DayPoint[] }) {
  return (
    <Panel title="Daily trend" description="Calls, answered, engaged and applied per day, both programs.">
      {daily.length === 0 ? <p className="text-sm text-muted-foreground">No days with calls in this range.</p> : (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={daily} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fontSize: 11 }} minTickGap={24} />
              <YAxis tick={{ fontSize: 11 }} width={48} tickFormatter={(v: number) => fmtInt(v)} />
              <Tooltip {...tooltipStyle} labelFormatter={(l) => fmtDate(String(l))} formatter={(v: number) => fmtInt(v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="calls" name="Calls" stroke={COLORS.calls} dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="answered" name="Answered" stroke={COLORS.answered} dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="engaged" name="Engaged" stroke={COLORS.engaged} dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="applied" name="Applied / results" stroke={COLORS.applied} dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

function Delta({ cur, prev }: { cur: number; prev: number }) {
  const p = pctChange(cur, prev);
  return <span className={p == null ? "text-muted-foreground" : p >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>{fmtDelta(p)}</span>;
}

function WhatMoved({ now, prev, ready }: { now: Partial<Record<Program, AggregatePayload>>; prev: Partial<Record<Program, AggregatePayload>>; ready: boolean }) {
  const rows = useMemo(() => movedRows(now, prev), [now, prev]);
  return (
    <Panel title="What moved" description="Each program against the same number of days just before.">
      {!ready ? <Skeleton className="h-24" /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground"><tr className="text-left">
              <th className="py-2 pr-4 font-medium">Program</th><th className="py-2 pr-4 font-medium text-right">Calls</th><th className="py-2 pr-4 font-medium text-right">Change</th>
              <th className="py-2 pr-4 font-medium text-right">Connect rate</th><th className="py-2 pr-4 font-medium text-right">Change</th>
              <th className="py-2 pr-4 font-medium text-right">Main result</th><th className="py-2 font-medium text-right">Change</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-t">
                  <td className="py-2 pr-4 font-medium">{r.label}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(r.calls)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums"><Delta cur={r.calls} prev={r.prevCalls} /></td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtPct(r.connect)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums text-muted-foreground">{fmtPts(pointsChange(r.connect, r.prevConnect)) || "–"}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(r.applied)} <span className="text-xs text-muted-foreground">{r.label === "KKB" ? "applications" : "jobs posted"}</span></td>
                  <td className="py-2 text-right tabular-nums"><Delta cur={r.applied} prev={r.prevApplied} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function RecentCampaigns({ rows, loading }: { rows: ReturnType<typeof recentCampaigns>; loading: boolean }) {
  return (
    <Panel title="Recent campaigns" description="Newest first, both programs, in the selected range."
      action={<Button asChild variant="ghost" size="sm"><Link to="/campaigns">All campaigns</Link></Button>}>
      {loading ? <Skeleton className="h-40" /> : rows.length === 0 ? <p className="text-sm text-muted-foreground">No campaigns in this range.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground"><tr className="text-left">
              <th className="py-2 pr-4 font-medium">Date</th><th className="py-2 pr-4 font-medium">Campaign</th><th className="py-2 pr-4 font-medium">Where</th>
              <th className="py-2 pr-4 font-medium text-right">Calls</th><th className="py-2 pr-4 font-medium text-right">Answered</th>
              <th className="py-2 pr-4 font-medium text-right">Engaged</th><th className="py-2 pr-4 font-medium text-right">High intent</th><th className="py-2 font-medium text-right">Converted</th>
            </tr></thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={`${c.program}-${c.campaignType}-${c.campaignDate}-${c.region}-${i}`} className="border-t">
                  <td className="py-2 pr-4 whitespace-nowrap">{c.campaignDate ? fmtDate(c.campaignDate) : "–"}</td>
                  <td className="py-2 pr-4"><span className="text-xs font-medium text-muted-foreground mr-1.5">{c.program.toUpperCase()}</span>{c.campaignType || "Unnamed"}</td>
                  <td className="py-2 pr-4 text-muted-foreground">{[c.region, c.language].filter(Boolean).join(" · ") || "–"}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(c.totalCalls)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(c.answered)} <span className="text-xs text-muted-foreground">{fmtPct(ratio(c.answered, c.totalCalls))}</span></td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(c.engaged)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(c.highIntent)}</td>
                  <td className="py-2 text-right tabular-nums">{fmtInt(c.converted)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function CitySplit({ gzb, ka, loading }: { gzb: Partial<Record<Program, AggregatePayload>>; ka: Partial<Record<Program, AggregatePayload>>; loading: boolean }) {
  const cities = [{ key: "GZB" as const, data: gzb }, { key: "KA" as const, data: ka }];
  return (
    <Panel title="By city" description="Ghaziabad runs Hindi bots, Hubli-Dharwad Kannada bots.">
      {loading ? <Skeleton className="h-28" /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {cities.map(({ key, data }) => {
            const k = data.kkb?.metrics; const d = data.dkb?.metrics;
            const calls = num(k, "totalCalls") + num(d, "totalCalls");
            const answered = num(k, "answeredCalls") + num(d, "answeredCalls");
            return (
              <div key={key} className="rounded-lg border p-4 space-y-2">
                <div className="flex items-baseline justify-between"><span className="font-medium">{CITY[key]}</span><span className="text-xs text-muted-foreground">{data.kkb?.missingSource || data.kkb?.error ? "Data missing" : ""}</span></div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">Calls</dt><dd className="text-right tabular-nums">{fmtInt(calls)}</dd>
                  <dt className="text-muted-foreground">Connect rate</dt><dd className="text-right tabular-nums">{fmtPct(ratio(answered, calls))}</dd>
                  <dt className="text-muted-foreground">Engaged (KKB)</dt><dd className="text-right tabular-nums">{fmtInt(num(k, "engagedCalls"))}</dd>
                  <dt className="text-muted-foreground">Applications (KKB)</dt><dd className="text-right tabular-nums">{fmtInt(num(k, "applicationsTotal"))}</dd>
                  <dt className="text-muted-foreground">Jobs posted (DKB)</dt><dd className="text-right tabular-nums">{fmtInt(num(d, "newJobsPosted"))}</dd>
                </dl>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

function Stages({ rows }: { rows: { label: string; value: number }[] }) {
  const top = rows[0]?.value || 0;
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="space-y-1">
          <div className="flex justify-between text-sm"><span>{r.label}</span><span className="tabular-nums">{fmtInt(r.value)} <span className="text-xs text-muted-foreground">{top ? fmtPct(r.value / top) : ""}</span></span></div>
          <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${top ? Math.min(100, (r.value / top) * 100) : 0}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

function BotResults({ kkb, dkb }: { kkb?: AggregatePayload; dkb?: AggregatePayload }) {
  const k = kkb?.metrics; const d = dkb?.metrics;
  const outcomes = countsOf([kkb?.aggregates.outcomes ?? []], (r) => r.outcome, (r) => r.count).slice(0, 6);
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Panel title="Job seeker bots (KKB)" description="People at each step; share of people called.">
        <Stages rows={[
          { label: "Called", value: num(k, "seekers") },
          { label: "Answered", value: num(k, "answeredSeekers") },
          { label: "Engaged", value: num(k, "engagedSeekers") },
          { label: "Shown jobs", value: num(k, "jobsShownSeekers") },
          { label: "High intent", value: num(k, "highIntentSeekers") },
          { label: "Applied", value: num(k, "appliedSeekers") },
        ]} />
        {outcomes.length ? (
          <div className="mt-4 pt-3 border-t">
            <p className="text-xs font-medium text-muted-foreground mb-2">Top call outcomes</p>
            <ul className="space-y-1 text-sm">{outcomes.map((o) => <li key={o.label} className="flex justify-between"><span>{o.label}</span><span className="tabular-nums">{fmtInt(o.count)}</span></li>)}</ul>
          </div>
        ) : null}
      </Panel>
      <Panel title="Job provider bots (DKB)" description="Calls at each step; share of calls made.">
        <Stages rows={[
          { label: "Called", value: num(d, "totalCalls") },
          { label: "Answered", value: num(d, "answeredCalls") },
          { label: "Productive", value: num(d, "productiveCalls") },
          { label: "Jobs posted", value: num(d, "newJobsPosted") },
        ]} />
        <p className="mt-4 pt-3 border-t text-sm flex justify-between"><span className="text-muted-foreground">New openings</span><span className="tabular-nums">{fmtInt(num(d, "newOpenings"))}</span></p>
      </Panel>
    </div>
  );
}

function CountList({ title, description, rows }: { title: string; description: string; rows: { label: string; count: number }[] }) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  const shown = rows.slice(0, 10);
  return (
    <Panel title={title} description={description}>
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">No drop reasons recorded in this range.</p> : (
        <ul className="space-y-2">
          {shown.map((r) => (
            <li key={r.label} className="space-y-1">
              <div className="flex justify-between text-sm"><span>{r.label}</span><span className="tabular-nums">{fmtInt(r.count)} <span className="text-xs text-muted-foreground">{fmtPct(ratio(r.count, total))}</span></span></div>
              <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-chart-5" style={{ width: `${total ? (r.count / total) * 100 : 0}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
