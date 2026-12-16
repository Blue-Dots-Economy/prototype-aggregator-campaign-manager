// Pilot Results page: the bluedotsdashboard Results layout (headline numbers, daily trend, what
// moved, recent campaigns, cities, one panel per bot program, why calls ended) on the same
// campaign data as Campaign Overview, plus applications and Blue Dotted profiles. Location quality
// on calls (pincode, landmark) needs the Raya call copy, which is empty in this project.
import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Panel } from "@/components/Panel";
import { MetricCard } from "@/components/metrics/MetricCard";
import { InfoTip } from "@/components/explain/InfoTip";
import { OverviewFilters, type OverviewFilterValue } from "@/components/metrics/OverviewFilters";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { registry } from "@/programs/registry";
import { useCampaignList, useProgramAggregates, type OverviewFilters as Filters } from "@/programs/useProgramAggregates";
import type { AggregatePayload } from "@/lib/snapshot.functions";
import { fetchDistrictExtras } from "@/lib/district-extras.functions";
import {
  countsOf, dailyOf, instancesFor, istInstants, profileTotals, lastDays, movedRows, num, pctChange, pointsChange, previousRange, ratio, recentCampaigns,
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
            <Button asChild variant="outline" size="sm"><Link to="/results/campaigns">Campaigns</Link></Button>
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
          <Applications kkb={now.data.kkb} />
          <Profiles state={value.state} range={range} />
          <DailyChart daily={dailyOf([now.data.kkb, now.data.dkb])} />
          <WhatMoved now={now.data} prev={before.data} ready={!!before.kkb.data && !!before.dkb.data} />
          <RecentCampaigns rows={recentCampaigns({ kkb: kkbList.data, dkb: dkbList.data })} loading={kkbList.isLoading || dkbList.isLoading} />
          {allCities ? <CitySplit gzb={gzb.data} ka={ka.data} loading={!gzb.kkb.data || !ka.kkb.data} /> : null}
          <BotResults kkb={now.data.kkb} dkb={now.data.dkb} />
          <CountList
            title="Why calls ended"
            description="Drop reasons on calls that did not finish, both programs."
            rows={countsOf([now.data.kkb?.aggregates.drops ?? [], now.data.dkb?.aggregates.drops ?? []], (r) => r.reason, (r) => r.count)}
            info="The reason recorded when a call ended early. % is the share of all calls with a reason."
          />
          <div className="grid gap-3 lg:grid-cols-3">
            <CountList title="Intent score (KKB)" description="How keen people were to get a job, scored on the call."
              rows={countsOf([now.data.kkb?.aggregates.intents ?? []], (r) => `Score ${r.score}`, (r) => r.count)}
              info="Intent score the bot gave each answered job seeker call. 5 or more = high intent." />
            <CountList title="Job status (KKB)" description="What people said about their work today."
              rows={countsOf([now.data.kkb?.aggregates.jobStatus ?? []], (r) => r.status, (r) => r.count)}
              info="Current job status people told the job seeker bot, for example unemployed or working." />
            <CountList title="Calls by region" description="Where the calls went, both programs."
              rows={countsOf([now.data.kkb?.aggregates.regions ?? [], now.data.dkb?.aggregates.regions ?? []], (r) => r.region, (r) => r.count)}
              info="Calls grouped by the region recorded on the contact." />
          </div>
          <CountList title="Call outcomes (KKB)" description="How each answered job seeker call ended."
            rows={countsOf([now.data.kkb?.aggregates.outcomes ?? []], (r) => r.outcome, (r) => r.count)}
            info="The final outcome the bot recorded on each KKB call, for example applied, not interested, call back." />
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
  const people = num(k, "seekers");
  return (
    <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
      <MetricCard label="Total calls" value={calls} previous={cmp(pCalls)} trend={spark((x) => x.calls)} comparisonLabel="previous period"
        info={<>Every call the KKB and DKB bots made in the selected dates, answered or not, test calls left out. Change compares with the same number of days just before.</>} />
      <MetricCard label="Answered calls" value={answered} previous={cmp(pAnswered)} trend={spark((x) => x.answered)} comparisonLabel="previous period"
        info={<>Calls where someone picked up, KKB plus DKB. Unanswered calls = {fmtInt(calls - answered)}.</>} />
      <MetricCard label="Connect rate" value={fmtPct(connect)} trend={spark((x) => (x.calls ? x.answered / x.calls : 0))}
        sub={rateSub(`${fmtInt(answered)} of ${fmtInt(calls)} calls answered`, connect, pConnect)}
        info={<>Answered calls ÷ total calls. The change is in percentage points (pts) against the previous period.</>} />
      <MetricCard label="Unique people called (KKB)" value={people}
        sub={`${fmtInt(num(k, "answeredSeekers"))} of them answered`}
        info={<>Different phone numbers the job seeker bots called. One person called three times counts once.</>} />
      <MetricCard label="Engaged rate (KKB)" value={fmtPct(engaged)}
        sub={engaged == null ? "No KKB calls answered" : rateSub(`${fmtInt(num(k, "engagedCalls"))} of ${fmtInt(num(k, "answeredCalls"))} answered calls`, engaged, pEngaged)}
        info={<>Answered job seeker calls where the person talked with the bot past the opening (engaged) ÷ answered KKB calls.</>} />
      <MetricCard label="Calls with an application" value={num(k, "applicationsTotal")} previous={cmp(num(pk, "applicationsTotal"))}
        trend={spark((x) => x.applied)} comparisonLabel="previous period"
        info={<>Answered KKB calls in which the person applied to at least one job (submitted or blocked). One call with three applications counts once; see Applications submitted below for the full count.</>} />
      <MetricCard label="Conversion rate (KKB)" value={fmtPct(conv)}
        sub={conv == null ? "No KKB seekers answered" : rateSub(`${fmtInt(num(k, "appliedSeekers"))} of ${fmtInt(num(k, "answeredSeekers"))} people who answered`, conv, pConv)}
        info={<>People who applied to a job on a call ÷ people who answered a KKB call. Counted in people, not calls.</>} />
      <MetricCard label="Avg talk time (KKB)" value={`${num(k, "avgDuration").toFixed(0)} s`}
        info={<>Average length of answered job seeker calls, in seconds. Unanswered calls are left out.</>} />
      <MetricCard label="High intent seekers (KKB)" value={num(k, "highIntentSeekers")}
        info={<>People whose intent score from the call was 5 or more, meaning they clearly want a job now.</>} />
      <MetricCard label="Jobs posted (DKB)" value={num(d, "newJobsPosted")} previous={cmp(num(pd, "newJobsPosted"))} comparisonLabel="previous period"
        info={<>New job posts that employers created through the job provider (DKB) bot calls in the selected dates.</>} />
      <MetricCard label="New openings (DKB)" value={num(d, "newOpenings")}
        info={<>Number of open positions in those new job posts. One post can have several openings.</>} />
      <MetricCard label="Productive calls (DKB)" value={num(d, "productiveCalls")}
        sub={`${fmtPct(ratio(num(d, "productiveCalls"), num(d, "totalCalls")))} of ${fmtInt(num(d, "totalCalls"))} DKB calls`}
        info={<>Job provider calls that produced something useful: a job post, an update or a confirmed hiring need.</>} />
    </div>
  );
}

function DailyChart({ daily }: { daily: DayPoint[] }) {
  return (
    <Panel title="Daily trend" info="Each line is a daily total for both programs. Applied counts calls with an application (KKB) plus DKB results." description="Calls, answered, engaged and applied per day, both programs.">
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
    <Panel title="What moved" info="Each program now vs the same number of days just before. Connect rate change is in percentage points." description="Each program against the same number of days just before.">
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
    <Panel title="Recent campaigns" info="One row per campaign and day. Answered % = answered ÷ calls. Converted = calls with an application (KKB) or a result (DKB)." description="Newest first, both programs, in the selected range."
      action={<Button asChild variant="ghost" size="sm"><Link to="/results/campaigns">All campaigns</Link></Button>}>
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
                  <td className="py-2 pr-4"><span className="text-xs font-medium text-muted-foreground mr-1.5">{c.program.toUpperCase()}</span>{c.campaignType ? (
                    <Link to="/results/campaigns/$campaign" params={{ campaign: c.campaignType }} search={{ program: c.program, date: c.campaignDate ?? undefined }} className="hover:underline">{c.campaignType}</Link>
                  ) : "Unnamed"}</td>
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
    <Panel title="By city" info="The same numbers split by city. Ghaziabad = Hindi bots, Hubli-Dharwad = Kannada bots." description="Ghaziabad runs Hindi bots, Hubli-Dharwad Kannada bots.">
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
      <Panel title="Job seeker bots (KKB)" info="Each step counts different people. The % is the share of people called who reached that step." description="People at each step; share of people called.">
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
      <Panel title="Job provider bots (DKB)" info="Each step counts calls. The % is the share of DKB calls that reached that step." description="Calls at each step; share of calls made.">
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

function CountList({ title, description, rows, info }: { title: string; description: string; rows: { label: string; count: number }[]; info: string }) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  const shown = rows.slice(0, 10);
  return (
    <Panel title={title} description={description} info={info}>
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

function Tile({ label, value, sub, info }: { label: string; value: string; sub?: string; info: string }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="flex items-center gap-1 text-xs text-muted-foreground">{label}<InfoTip label={label}>{info}</InfoTip></p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {sub ? <p className="mt-1 text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

function Applications({ kkb }: { kkb?: AggregatePayload }) {
  const k = kkb?.metrics;
  const calls = num(k, "totalCalls");
  const apps = num(k, "totalApplications");
  const callsWithApp = num(k, "applicationsTotal");
  // Older data sources do not send totalApplications; do not show 0 when calls did have applications.
  const appsKnown = typeof k?.totalApplications === "number" && !(apps === 0 && callsWithApp > 0);
  return (
    <Panel title="Job applications on calls (KKB)" info="Applications made by talking to the bot. In-app applications are in the Blue Dotted profiles panel." description="Applications job seekers made through the bot during calls in this range.">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <Tile label="Calls made" info="Every KKB call in the selected dates, answered or not." value={fmtInt(calls)} sub={`${fmtInt(num(k, "answeredCalls"))} answered`} />
        <Tile label="Applications submitted" info="Total jobs applied to on KKB calls. One call where a person applies to three jobs adds 3." value={appsKnown ? fmtInt(apps) : "Not reported"} sub="Every job applied to, summed" />
        <Tile label="Calls with an application" info="Answered KKB calls with at least one application, submitted or blocked." value={fmtInt(callsWithApp)} sub={`${fmtPct(ratio(callsWithApp, num(k, "answeredCalls")))} of answered calls`} />
        <Tile label="Applications per call" info="Applications submitted ÷ calls made. The line below divides by answered calls instead." value={appsKnown && calls ? (apps / calls).toFixed(2) : "–"} sub={`${appsKnown && num(k, "answeredCalls") ? (apps / num(k, "answeredCalls")).toFixed(2) : "–"} per answered call`} />
        <Tile label="People who applied on a call" info="Different people (phone numbers) who applied to at least one job on a KKB call." value={fmtInt(num(k, "appliedSeekers"))} sub={`of ${fmtInt(num(k, "answeredSeekers"))} people who answered`} />
      </div>
    </Panel>
  );
}

function Profiles({ state, range }: { state: string; range: Range }) {
  const fn = useServerFn(fetchDistrictExtras);
  const instances = instancesFor(state);
  const span = istInstants(range);
  const reads = useQueries({
    queries: instances.flatMap((instance) => [null, "voice"].map((source) => ({
      queryKey: ["results-profiles", instance, span.from, span.to, source],
      queryFn: () => fn({ data: { instance, from: span.from, to: span.to, source } }),
      staleTime: 5 * 60_000, retry: 1, refetchOnWindowFocus: false,
    }))),
  });
  const all = reads.filter((_, i) => i % 2 === 0);
  const voice = reads.filter((_, i) => i % 2 === 1);
  const loading = all.some((q) => q.isLoading);
  const failed = all.find((q) => q.isError);
  const t = profileTotals(all.map((q) => q.data));
  const v = profileTotals(voice.map((q) => q.data));
  const where = instances.map((i) => (i === "UP" ? "Uttar Pradesh" : "Karnataka")).join(" + ");
  return (
    <Panel title="Blue Dotted profiles" info="Counts from the Blue Dots app, the same read as My Bluedots, for people who joined in the selected dates." description={`Job seekers who joined Blue Dots in this range, ${where}. Same counts as My Bluedots.`}>
      {failed ? <p className="text-sm text-muted-foreground">Profiles could not load: {(failed.error as Error | null)?.message ?? "unknown error"}</p> : loading ? <Skeleton className="h-24" /> : (
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-6">
          <Tile label="Joined Blue Dots" info="Job seekers who created a Blue Dots account in the selected dates, any channel." value={fmtInt(t.joined)} sub="Unique job seekers" />
          <Tile label="Joined through a bot call" info="Of those, people whose account was created through a voice bot call." value={fmtInt(v.joined)} sub={`${fmtPct(ratio(v.joined, t.joined))} of everyone who joined`} />
          <Tile label="Profiles created" info="People who started a profile (live or draft), from the ones who joined in these dates." value={fmtInt(t.profiles)} sub="Live or draft profile" />
          <Tile label="Live profiles" info="Profiles that are published and visible to employers." value={fmtInt(t.live)} sub={`${fmtPct(ratio(t.live, t.joined))} of joined`} />
          <Tile label="Profiles with a location" info="Live profiles where the person gave a real location instead of the default area." value={fmtInt(t.withLocation)} sub={`${fmtPct(ratio(t.withLocation, t.liveCounted))} of live profiles`} />
          <Tile label="Applied in the app" info="People from this group who applied to a job inside the Blue Dots app, any time." value={fmtInt(t.appliedInApp)} sub="Of those who joined, applied on Blue Dots" />
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Location quality on calls (pincode, nearby landmark, both) needs the Raya call copy, which is empty in this project.</p>
    </Panel>
  );
}
