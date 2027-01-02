// Pilot Results page: the bluedotsdashboard Results layout (headline numbers, daily trend, what
// moved, recent campaigns, cities, one panel per bot program, why calls ended) on the same
// campaign data as Campaign Overview, plus applications and Blue Dotted profiles. Location quality
// on calls (pincode, landmark) needs the Raya call copy, which is empty in this project.
import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useQueries } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiStrip, KpiTile, Section } from "./KpiStrip";
import { InfoTip } from "@/components/explain/InfoTip";
import { PageHeader } from "@/components/explain/PageHeader";
import { NoDataState } from "@/components/EmptyState";
import { OverviewFilters, type OverviewFilterValue } from "@/components/metrics/OverviewFilters";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { HubliUnavailableNotice } from "@/components/HubliUnavailableNotice";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { registry } from "@/programs/registry";
import { humanizeCampaignType } from "@/lib/campaign-name";
import { outcomeText } from "@/components/pilot-calls/calls-view";
import { useCampaignList, useKkbCallOutcomes, useProgramAggregates, type OverviewFilters as Filters } from "@/programs/useProgramAggregates";
import type { AggregatePayload } from "@/lib/snapshot.functions";
import { fetchDistrictExtras } from "@/lib/district-extras.functions";
import {
  applicationsOf, storySummary, type ResultsSearch, countsOf, dailyOf, instancesFor, istInstants, profileTotals, lastDays, movedRows, num, pctChange, pointsChange, previousRange, ratio, recentCampaigns,
  type DayPoint, type Program, type Range,
} from "@/lib/results-home";

const fmtInt = (n: number) => Math.round(n).toLocaleString("en-IN");
const fmtPct = (r: number | null) => (r == null ? "–" : `${(r * 100).toFixed(1)}%`);
const fmtPts = (p: number | null) => (p == null ? "" : `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(1)} pts`);
const fmtDelta = (p: number | null) => (p == null ? "–" : Math.round(p) === 0 ? "0%" : `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(0)}%`);
const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const CITY = { GZB: "Ghaziabad", KA: "Hubli-Dharwad" } as const;
const COLORS = { rows: "var(--color-chart-1)", answered: "var(--color-chart-2)", engaged: "var(--color-chart-3)", applied: "var(--color-chart-4)" };
const tooltipStyle = { contentStyle: { background: "var(--color-card)", border: "1px solid var(--color-border)", borderRadius: 8, fontSize: 12 } } as const;

const DEFAULT_DAYS = 30;
// The filter shows the real default range (last 30 days), never "All time".
const blank = (): OverviewFilterValue => {
  const r = lastDays(DEFAULT_DAYS);
  return { state: "all", dateFrom: r.from, dateTo: r.to, campaignType: "all", channel: "all" };
};

function useScope(filters: Filters, enabled = true) {
  const kkb = useProgramAggregates(registry.kkb, filters, enabled);
  const dkb = useProgramAggregates(registry.dkb, filters, enabled);
  return { kkb, dkb, data: { kkb: kkb.data, dkb: dkb.data } as Partial<Record<Program, AggregatePayload>> };
}

/** The filters from the page link; anything missing is the default (all cities, all calls, last 30 days). */
const fromSearch = (s: ResultsSearch): OverviewFilterValue => ({ ...blank(), state: s.city ?? "all", channel: s.calls ?? "all", ...(s.from && s.to ? { dateFrom: s.from, dateTo: s.to } : {}) });
const toSearch = (v: OverviewFilterValue): ResultsSearch => {
  const b = blank();
  return { city: v.state === "all" ? undefined : v.state, calls: v.channel === "all" ? undefined : v.channel, ...(v.dateFrom && v.dateTo && (v.dateFrom !== b.dateFrom || v.dateTo !== b.dateTo) ? { from: v.dateFrom, to: v.dateTo } : {}) };
};

/** With `search`/`onSearch` the filters live in the page link (Back and a shared link keep them); without, in local state. */
export function ResultsHome({ search, onSearch }: { search?: ResultsSearch; onSearch?: (s: ResultsSearch) => void } = {}) {
  const [local, setLocal] = useState<OverviewFilterValue>(blank);
  const value = search ? fromSearch(search) : local;
  const setValue = (v: OverviewFilterValue) => (onSearch ? onSearch(toSearch(v)) : setLocal(v));
  const range: Range = value.dateFrom && value.dateTo ? { from: value.dateFrom, to: value.dateTo } : lastDays(DEFAULT_DAYS);
  const prev = previousRange(range);
  const base = { state: value.state, channel: value.channel, campaignType: "all" };
  const now = useScope({ ...base, dateFrom: range.from, dateTo: range.to });
  // The comparison and city splits wait for the headline numbers: firing all of them at once
  // made the database cancel the slowest ("canceling statement due to statement timeout").
  const nowSettled = !now.kkb.isFetching && !now.dkb.isFetching && !!now.kkb.data && !!now.dkb.data;
  const before = useScope({ ...base, dateFrom: prev.from, dateTo: prev.to }, nowSettled);
  const allCities = value.state === "all";
  const gzb = useScope({ ...base, state: "GZB", dateFrom: range.from, dateTo: range.to }, allCities && nowSettled);
  const ka = useScope({ ...base, state: "KA", dateFrom: range.from, dateTo: range.to }, allCities && nowSettled);
  const listFilters = { state: value.state, channel: value.channel, dateFrom: range.from, dateTo: range.to };
  const kkbList = useCampaignList(registry.kkb, listFilters);
  const dkbList = useCampaignList(registry.dkb, listFilters);

  // Same read as Campaign Overview: the aggregate payload fills outcomes for DKB only.
  const outcomes = useKkbCallOutcomes({ ...base, dateFrom: range.from, dateTo: range.to }, nowSettled);

  const profiles = useProfiles(value.state, range);
  // Numbers kept from the previous filters are not this view's: show loading instead of mixing two periods.
  const loading = !now.kkb.data || !now.dkb.data || !!now.kkb.isPlaceholderData || !!now.dkb.isPlaceholderData;
  const failed = [now.kkb, now.dkb].find((q) => q.isError || q.data?.error);
  const updating = [now.kkb, now.dkb, before.kkb, before.dkb].some((q) => q.isFetching);
  const missing = [now.kkb.data?.missingSource, now.dkb.data?.missingSource].find(Boolean);
  const k = now.data.kkb?.metrics; const d = now.data.dkb?.metrics;
  const calls = num(k, "totalCalls") + num(d, "totalCalls");
  // Kept-over data from the previous filters is not ready: it belongs to another range.
  const ready = (...qs: Array<{ data?: unknown; isPlaceholderData: boolean }>) => qs.every((q) => !!q.data && !q.isPlaceholderData);
  const anyFailed = (...qs: Array<{ isError: boolean; data?: { error?: string } }>) => qs.some((q) => q.isError || !!q.data?.error);
  const prevReady = ready(before.kkb, before.dkb);
  // Both periods must hold the same sources, or the change figures compare different things.
  const prevFailed = anyFailed(before.kkb, before.dkb) || !!missing || !!before.kkb.data?.missingSource || !!before.dkb.data?.missingSource;
  const prevFailedText = missing ? "This period is missing Hubli-Dharwad, so there is no comparison." : "The comparison period could not load. Refresh to try again.";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Results"
        purpose={<>{fmtDate(range.from)} – {fmtDate(range.to)}{allCities ? "" : `, ${CITY[value.state as "GZB" | "KA"]}`}. Changes compare with {fmtDate(prev.from)} – {fmtDate(prev.to)}.</>}
        actions={<>
          {updating && !loading ? <span className="text-xs text-muted-foreground" aria-live="polite">Updating…</span> : null}
          <Button asChild variant="outline" size="sm" className="min-h-11 sm:min-h-0"><Link to="/results/campaigns">Campaigns</Link></Button>
        </>}
        // Clearing the dates goes back to the last 30 days, which is what the page shows.
        toolbar={<OverviewFilters value={value} onChange={(v) => setValue(v.dateFrom || v.dateTo ? v : { ...v, dateFrom: blank().dateFrom, dateTo: blank().dateTo })} showChannel allowAllTime={false} defaultValue={blank()} />}
      />

      {/* missingSource is only ever Hubli-Dharwad. */}
      {missing || kkbList.kaUnavailable || outcomes.kaUnavailable ? <HubliUnavailableNotice /> : null}

      {failed ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-3">
            <span title={failed.data?.error ?? (failed.error as Error | null)?.message ?? undefined}>Results could not load. The database may be busy; try again in a moment.</span>
            <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => { now.kkb.refetch(); now.dkb.refetch(); }}>Try again</Button>
          </AlertDescription>
        </Alert>
      ) : loading ? (
        <Skeletons />
      ) : calls === 0 ? (
        <NoDataState reason="no_results" onClearFilters={JSON.stringify(toSearch(value)) === "{}" ? undefined : () => setValue(blank())} />
      ) : (
        <>
          <Story outcomes={ready(outcomes) ? outcomes.data ?? [] : null} outcomesFailed={outcomes.isError} now={now.data} prev={prevReady && !prevFailed ? before.data : {}} deltaLabel={`vs ${fmtDate(prev.from)} – ${fmtDate(prev.to)}`} profiles={profiles}
            prevReady={prevReady} prevFailed={prevFailed} prevFailedText={prevFailedText}
            cities={allCities ? <CitySplit total={calls} gzb={gzb.data} ka={ka.data} loading={!ready(gzb.kkb, gzb.dkb, ka.kkb, ka.dkb)} failed={anyFailed(gzb.kkb, gzb.dkb, ka.kkb, ka.dkb)} onPick={(state) => setValue({ ...value, state })} /> : null}
            campaigns={<RecentCampaigns rows={recentCampaigns({ kkb: kkbList.data, dkb: dkbList.data })} channel={value.channel} loading={!ready(kkbList, dkbList)} failed={kkbList.isError || dkbList.isError} />} />
        </>
      )}
    </div>
  );
}

/** Short on purpose: the answer first (sentences, 4 numbers, the two funnels, the trend, the campaigns), every other breakdown behind "More detail". */
function Story({ outcomes, outcomesFailed, now, prev, deltaLabel, profiles, prevReady, prevFailed, prevFailedText, cities, campaigns }: {
  /** null while loading. */
  outcomes: { outcome: string; n: number }[] | null; outcomesFailed: boolean;
  now: Partial<Record<Program, AggregatePayload>>; prev: Partial<Record<Program, AggregatePayload>>; deltaLabel: string;
  profiles: ProfilesRead; prevReady: boolean; prevFailed: boolean; prevFailedText: string; cities: React.ReactNode; campaigns: React.ReactNode;
}) {
  const kkb = now.kkb; const dkb = now.dkb;
  const k = kkb?.metrics; const d = dkb?.metrics;
  const daily = dailyOf([kkb, dkb]);
  const calls = num(k, "totalCalls") + num(d, "totalCalls");
  const answered = num(k, "answeredCalls") + num(d, "answeredCalls");
  const apps = applicationsOf(k);
  const profilesReady = !profiles.loading && !profiles.failed;
  const lines = storySummary({
    calls, answered, people: num(k, "answeredSeekers"), engagedCalls: num(k, "engagedCalls"), kkbAnswered: num(k, "answeredCalls"),
    highIntent: num(k, "highIntentSeekers"), appliedPeople: num(k, "appliedSeekers"), applications: apps ?? 0, applicationsKnown: apps != null,
    joined: profilesReady ? profiles.t.joined : null, joinedByCall: profilesReady ? profiles.v.joined : null, joinedArea: profiles.widerArea,
    jobsPosted: num(d, "newJobsPosted"), openings: num(d, "newOpenings"),
  });
  const drops = countsOf([kkb?.aggregates.drops ?? []], (r) => r.reason, (r) => r.count);
  return (
    <>
      <section aria-labelledby="glance-title" className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 id="glance-title" className="font-display text-base font-semibold text-brand-navy">This period at a glance</h2>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed">
          {lines.map((l) => <li key={l} className="flex gap-2"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-navy" />{l}</li>)}
        </ul>
      </section>

      <KpiRow now={now} prev={prev} kkbDaily={dailyOf([kkb])} deltaLabel={deltaLabel} profiles={profiles} />

      <div className="grid gap-3 lg:grid-cols-2">
        <SeekerFunnel kkb={kkb} />
        <ProviderFunnel dkb={dkb} />
      </div>

      <DailyChart daily={daily} />

      {campaigns}

      <details className="group rounded-xl border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 sm:px-5 [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block font-display text-base font-semibold text-brand-navy">More detail</span>
            <span className="block text-xs text-muted-foreground">Why calls ended, intent, applications, profiles, change vs before, cities, regions</span>
          </span>
          <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 border-t p-3 sm:p-4">
          <WhatMoved now={now} prev={prev} ready={prevReady} failed={prevFailed} failedText={prevFailedText} />
          {cities}
          <div className="grid gap-3 lg:grid-cols-2">
            <CountList title="Why calls ended (KKB)" description="Drop reasons on job seeker calls that did not finish." rows={drops}
              info="The reason recorded when a call ended early. % is the share of all calls with a reason." />
            <CountList title="Call outcomes (KKB)" description="How every uploaded job seeker row ended, including ones not dialled."
              rows={countsOf([outcomes ?? []], (r) => outcomeText(r.outcome), (r) => r.n)}
              empty={outcomesFailed ? "Call outcomes could not load. Refresh to try again." : outcomes ? undefined : "Loading…"}
              info="The outcome recorded on each KKB row, answered or not. Completed means the call ended normally, so it is higher than Answered. Same numbers as Call outcomes on Campaign Overview. The total is rows uploaded, so it can be higher than Total calls." />
            <CountList title="Intent score (KKB)" description="How keen people were to get a job, scored on the call."
              rows={countsOf([(kkb?.aggregates.intents ?? []).filter((r) => Number(r.score) > 0)], (r) => `Score ${r.score}`, (r) => r.count)}
              info="Job seeker calls with an intent score of 1 to 10. Calls without a score are left out. 5 or more = high intent. Counts calls, not people." />
            <CountList title="Job status (DKB)" description="What employers said about the job they were called for."
              rows={countsOf([dkb?.aggregates.jobStatus ?? []], (r) => r.status, (r) => r.count)}
              info="The job status recorded on each employer call, for example active or closed. Counts calls, so an employer called twice counts twice." />
          </div>
          <Applications kkb={kkb} />
          <Profiles p={profiles} />
          <LocationCaptured />
          <CountList title="Rows by region (KKB)" description="Where the uploaded job seeker contacts are."
            rows={countsOf([kkb?.aggregates.regions ?? []], (r) => r.region, (r) => r.count)}
            info="Rows uploaded, grouped by campaign city. Includes contacts not dialled yet, so it can be higher than Total calls." />
        </div>
      </details>
    </>
  );
}

function Skeletons() {
  return (
    // Same blocks as the loaded page: summary, 4 headline tiles, the two funnels, the daily trend.
    <div className="space-y-5" role="status" aria-busy="true" aria-label="Loading results">
      <Skeleton className="h-32 rounded-xl" />
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="space-y-3 bg-card p-4"><Skeleton className="h-3 w-24" /><Skeleton className="h-7 w-20" /><Skeleton className="h-3 w-32" /></div>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2"><Skeleton className="h-64 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

function KpiRow({ now, prev, kkbDaily, deltaLabel, profiles }: { now: Partial<Record<Program, AggregatePayload>>; prev: Partial<Record<Program, AggregatePayload>>; kkbDaily: DayPoint[]; deltaLabel: string; profiles: ProfilesRead }) {
  const k = now.kkb?.metrics; const d = now.dkb?.metrics;
  const pk = prev.kkb?.metrics; const pd = prev.dkb?.metrics;
  const hasPrev = !!(pk || pd);
  const calls = num(k, "totalCalls") + num(d, "totalCalls");
  const answered = num(k, "answeredCalls") + num(d, "answeredCalls");
  const pCalls = num(pk, "totalCalls") + num(pd, "totalCalls");
  const pct = (c: number, p: number) => (hasPrev ? pctChange(c, p) : null);
  const spark = (f: (x: DayPoint) => number) => (kkbDaily.length >= 2 ? kkbDaily.map(f) : undefined);
  const applied = num(k, "appliedSeekers");
  const profilesReady = !profiles.loading && !profiles.failed;
  const common = { deltaLabel };
  return (
    <KpiStrip>
      <KpiTile {...common} label="Total calls" value={fmtInt(calls)} delta={pct(calls, pCalls)} color={COLORS.rows}
        footnote={`${fmtPct(ratio(answered, calls))} answered (${fmtInt(answered)})`}
        info={<>Every KKB call dialled in the selected dates, answered or not, test calls left out, plus every DKB row in those dates. KKB contacts not dialled are not counted; DKB rows are counted even when not dialled yet (a few percent in past data). The change compares with the same number of days just before.</>} />
      <KpiTile {...common} label="People who applied" value={fmtInt(applied)} delta={pct(applied, num(pk, "appliedSeekers"))} color={COLORS.applied}
        footnote={`${fmtPct(ratio(applied, num(k, "answeredSeekers")))} of ${fmtInt(num(k, "answeredSeekers"))} job seekers who answered`}
        info={<>Different people who applied to at least one job on a job seeker (KKB) call. Counted in people, not calls.</>} />
      <KpiTile {...common} label="Joined Blue Dots" value={profilesReady ? fmtInt(profiles.t.joined) : "–"}
        footnote={profilesReady ? `${fmtInt(profiles.v.joined)} through a bot call${profiles.widerArea ? `, ${profiles.widerArea}` : ""}` : profiles.failed ? "Could not load" : "Loading…"}
        info={<>Job seekers who created a Blue Dots account in the selected dates, any channel. Same count as People & Jobs.</>} />
      <KpiTile {...common} label="Employers who posted jobs" value={fmtInt(num(d, "newJobsPosted"))} delta={pct(num(d, "newJobsPosted"), num(pd, "newJobsPosted"))}
        footnote={`${fmtInt(num(d, "newOpenings"))} openings, from employer (DKB) calls`}
        info={<>Different employers (phone numbers) who posted a new job on a job provider (DKB) call. Openings add up the vacancies on those posts.</>} />
    </KpiStrip>
  );
}

function DailyChart({ daily }: { daily: DayPoint[] }) {
  return (
    <Section title="Daily trend" info="Each line is a daily total for both programs, counted in calls. Rows uploaded includes contacts not dialled yet, so it can be higher than Total calls. Applied or job posted = KKB calls with a submitted application plus DKB calls where a job was posted." description="Rows uploaded, answered, engaged and results per day, both programs.">
      {daily.length === 0 ? <p className="text-sm text-muted-foreground">No days with calls in this range.</p> : (
        <div className="h-72" role="img" aria-label={`Daily trend, ${daily.length} day${daily.length === 1 ? "" : "s"}: ${fmtInt(daily.reduce((t, d) => t + d.rows, 0))} rows uploaded, ${fmtInt(daily.reduce((t, d) => t + d.answered, 0))} answered.`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={daily} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fontSize: 11 }} minTickGap={24} />
              <YAxis tick={{ fontSize: 11 }} width={48} tickFormatter={(v: number) => fmtInt(v)} />
              <Tooltip {...tooltipStyle} labelFormatter={(l) => fmtDate(String(l))} formatter={(v: number) => fmtInt(v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="rows" name="Rows uploaded" stroke={COLORS.rows} dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="answered" name="Answered" stroke={COLORS.answered} dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="engaged" name="Engaged" stroke={COLORS.engaged} dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="applied" name="Applied or job posted" stroke={COLORS.applied} dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Section>
  );
}

function Delta({ cur, prev }: { cur: number | null; prev: number | null }) {
  const p = cur == null ? null : pctChange(cur, prev);
  return <span className={p == null || Math.round(p) === 0 ? "text-muted-foreground" : p > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>{fmtDelta(p)}</span>;
}

function WhatMoved({ now, prev, ready, failed, failedText }: { now: Partial<Record<Program, AggregatePayload>>; prev: Partial<Record<Program, AggregatePayload>>; ready: boolean; failed: boolean; failedText: string }) {
  const rows = useMemo(() => movedRows(now, prev), [now, prev]);
  return (
    <Section title="What moved" info="Each program now vs the same number of days just before. Connect rate change is in percentage points." description="Each program against the same number of days just before.">
      {failed ? <p className="text-sm text-muted-foreground">{failedText}</p> : !ready ? <Skeleton className="h-24" /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground"><tr className="text-left">
              <th className="py-2 pr-4 font-medium">Program</th><th className="py-2 pr-4 font-medium text-right">Calls</th><th className="py-2 pr-4 font-medium text-right">Change<span className="sr-only"> in calls</span></th>
              <th className="py-2 pr-4 font-medium text-right">Connect rate</th><th className="py-2 pr-4 font-medium text-right">Change<span className="sr-only"> in connect rate</span></th>
              <th className="py-2 pr-4 font-medium text-right">Main result</th><th className="py-2 font-medium text-right">Change<span className="sr-only"> in main result</span></th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-t">
                  <td className="py-2 pr-4 font-medium">{r.label}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(r.calls)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums"><Delta cur={r.calls} prev={r.prevCalls} /></td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtPct(r.connect)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums text-muted-foreground">{fmtPts(pointsChange(r.connect, r.prevConnect)) || "–"}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{r.applied == null ? "Not reported" : fmtInt(r.applied)} <span className="text-xs text-muted-foreground">{r.label === "KKB" ? "applications" : "employers who posted"}</span></td>
                  <td className="py-2 text-right tabular-nums"><Delta cur={r.applied} prev={r.prevApplied} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function RecentCampaigns({ rows, channel, loading, failed }: { rows: ReturnType<typeof recentCampaigns>; channel?: string; loading: boolean; failed: boolean }) {
  return (
    <Section title="Recent campaigns" info="One row per campaign and day. Rows uploaded includes contacts not dialled, so it can be higher than Calls on the campaign's own page. Engaged and High intent count calls. Converted = calls with a submitted application (KKB) or employers actively hiring (DKB). DKB calls saved without a campaign name are not listed, but they count in the totals above." description="Newest first, both programs, in the selected range."
      action={<Button asChild variant="ghost" size="sm" className="min-h-11 sm:min-h-0"><Link to="/results/campaigns">All campaigns</Link></Button>}>
      {failed ? <p className="text-sm text-muted-foreground">Campaigns could not load. Refresh to try again.</p> : loading ? <Skeleton className="h-40" /> : rows.length === 0 ? <p className="text-sm text-muted-foreground">No campaigns in this range.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground"><tr className="text-left">
              <th className="py-2 pr-4 font-medium">Date</th><th className="py-2 pr-4 font-medium">Campaign</th><th className="hidden py-2 pr-4 font-medium sm:table-cell">Where</th>
              <th className="py-2 pr-4 font-medium text-right">Rows uploaded</th><th className="py-2 pr-4 font-medium text-right">Answered (% of rows)</th>
              <th className="hidden py-2 pr-4 font-medium text-right sm:table-cell">Engaged calls</th><th className="hidden py-2 pr-4 font-medium text-right sm:table-cell">High-intent calls</th><th className="py-2 font-medium text-right">Converted</th>
            </tr></thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={`${c.program}-${c.campaignType}-${c.campaignDate}-${c.region}-${i}`} className="border-t">
                  <td className="py-2 pr-4 whitespace-nowrap">{c.campaignDate ? fmtDate(c.campaignDate) : "–"}</td>
                  <td className="py-2 pr-4"><span className="text-xs font-medium text-muted-foreground mr-1.5">{c.program.toUpperCase()}</span>{c.campaignType ? (
                    <Link to="/results/campaigns/$campaign" params={{ campaign: c.campaignType }} search={{ program: c.program, date: c.campaignDate ?? undefined, region: c.region === "GZB" || c.region === "KA" ? c.region : undefined, channel: channel === "inbound" || channel === "outbound" ? channel : undefined, row: undefined }} className="inline-flex min-h-11 items-center hover:underline sm:min-h-0">{humanizeCampaignType(c.campaignType)}</Link>
                  ) : "Unnamed"}</td>
                  <td className="hidden py-2 pr-4 text-muted-foreground sm:table-cell">{[c.region, c.language].filter(Boolean).join(" · ") || "–"}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(c.totalCalls)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(c.answered)} <span className="text-xs text-muted-foreground">{fmtPct(ratio(c.answered, c.totalCalls))}</span></td>
                  <td className="hidden py-2 pr-4 text-right tabular-nums sm:table-cell">{fmtInt(c.engaged)}</td>
                  <td className="hidden py-2 pr-4 text-right tabular-nums sm:table-cell">{fmtInt(c.highIntent)}</td>
                  <td className="py-2 text-right tabular-nums">{fmtInt(c.converted)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function CitySplit({ total, gzb, ka, loading, failed, onPick }: { total: number; gzb: Partial<Record<Program, AggregatePayload>>; ka: Partial<Record<Program, AggregatePayload>>; loading: boolean; failed: boolean; onPick: (state: "GZB" | "KA") => void }) {
  const cities = [{ key: "GZB" as const, data: gzb }, { key: "KA" as const, data: ka }];
  const cityCalls = (data: Partial<Record<Program, AggregatePayload>>) => num(data.kkb?.metrics, "totalCalls") + num(data.dkb?.metrics, "totalCalls");
  // Calls with no city and no Hindi or Kannada bot count in the total but in neither city.
  const noCity = total - cityCalls(gzb) - cityCalls(ka);
  return (
    <Section flush title="By city" info="The same numbers split by city. Ghaziabad = Hindi bots, Hubli-Dharwad = Kannada bots. Click a city to see only its results." description="Ghaziabad runs Hindi bots, Hubli-Dharwad Kannada bots. Click a city to filter the page.">
      {failed ? <p className="m-4 text-sm text-muted-foreground">The city split could not load. Refresh to try again.</p> : loading ? <Skeleton className="m-4 h-20" /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground"><tr className="text-left">
              <th className="px-4 py-2 font-medium">City</th><th className="px-4 py-2 font-medium text-right">Calls</th><th className="px-4 py-2 font-medium text-right">Connect rate</th>
              <th className="px-4 py-2 font-medium text-right">Engaged (KKB)</th><th className="px-4 py-2 font-medium text-right">Calls with an application</th>
              <th className="px-4 py-2 font-medium text-right">Employers who posted (DKB)</th><th className="px-4 py-2 font-medium text-right">Avg talk time (KKB)</th>
            </tr></thead>
            <tbody>
              {cities.map(({ key, data }) => {
                const k = data.kkb?.metrics; const d = data.dkb?.metrics;
                const calls = num(k, "totalCalls") + num(d, "totalCalls");
                const answered = num(k, "answeredCalls") + num(d, "answeredCalls");
                const missing = data.kkb?.missingSource || data.kkb?.error || data.dkb?.missingSource || data.dkb?.error;
                return (
                  <tr key={key} className="border-t">
                    <td className="px-4 py-2">
                      <button type="button" onClick={() => onPick(key)} className="-mx-2 -my-1 inline-flex min-h-11 items-center rounded px-2 py-1 font-medium sm:min-h-0 text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{CITY[key]}</button>
                      {missing ? <span className="block text-xs text-muted-foreground">Data missing</span> : null}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtInt(calls)}</td>
                    <td className="px-4 py-2 text-right tabular-nums" title={`${fmtInt(answered)} of ${fmtInt(calls)} calls answered`}>{fmtPct(ratio(answered, calls))}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtInt(num(k, "engagedCalls"))}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtInt(num(k, "applicationsTotal"))}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtInt(num(d, "newJobsPosted"))}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{num(k, "answeredCalls") ? `${num(k, "avgDuration").toFixed(0)} s` : "–"}</td>
                  </tr>
                );
              })}
              {noCity > 0 ? (
                <tr className="border-t text-muted-foreground">
                  <td className="px-4 py-2">No city</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtInt(noCity)}</td>
                  <td colSpan={5} className="px-4 py-2 text-xs">Calls with no city and no Hindi or Kannada bot: in the total, in neither city.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function LocationCaptured() {
  return (
    <Section flush title="Location captured"
      info="Of the answered calls where the bot asked where the person lives: how often it got a pincode (valid 6-digit code), an area or a nearest landmark. Only whether it was captured is stored, never the place."
      description="Answered calls where the bot asked where the person lives, and how often it got a pincode, an area or a nearest landmark.">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground"><tr className="text-left">
            <th className="px-4 py-2 font-medium">Bot · city</th><th className="px-4 py-2 font-medium text-right">Answered calls asked</th>
            <th className="px-4 py-2 font-medium text-right">Pincode</th><th className="px-4 py-2 font-medium text-right">Area</th>
            <th className="px-4 py-2 font-medium text-right">Landmark</th><th className="px-4 py-2 font-medium text-right">Any of these</th>
          </tr></thead>
          <tbody><tr className="border-t"><td colSpan={6} className="px-4 py-6 text-center text-sm text-muted-foreground">
            No call-by-call records yet. These counts come from each call's captured answers, which fill in once the Raya call sync brings calls into this project.
          </td></tr></tbody>
        </table>
      </div>
    </Section>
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

function SeekerFunnel({ kkb }: { kkb?: AggregatePayload }) {
  const k = kkb?.metrics;
  return (
    <Section title="Job seeker funnel (KKB)" info="Each step counts different people. On the list is everyone in the campaign sheets, including people not dialled yet. The % is the share of people on the list who reached that step. Steps are not nested: High intent does not need Shown jobs, and Applied does not need High intent, so a step can be bigger than the one before." description="People at each step; share of people on the list.">
      <Stages rows={[
        { label: "On the list", value: num(k, "seekers") },
        { label: "Answered", value: num(k, "answeredSeekers") },
        { label: "Engaged", value: num(k, "engagedSeekers") },
        { label: "Shown jobs", value: num(k, "jobsShownSeekers") },
        { label: "High intent", value: num(k, "highIntentSeekers") },
        { label: "Applied", value: num(k, "appliedSeekers") },
      ]} />
    </Section>
  );
}

function ProviderFunnel({ dkb }: { dkb?: AggregatePayload }) {
  const d = dkb?.metrics;
  // newJobsPosted counts employers; this funnel counts calls.
  const posted = (d?.providerFunnel as { key: string; calls: number }[] | undefined)?.find((s) => s.key === "new_jobs");
  return (
    <Section title="Job provider funnel (DKB)" info="Each step counts calls. The % is the share of DKB calls that reached that step." description="Calls at each step; share of calls made.">
      <Stages rows={[
        { label: "On the list", value: num(d, "totalCalls") },
        { label: "Answered", value: num(d, "answeredCalls") },
        { label: "Productive", value: num(d, "productiveCalls") },
        ...(posted ? [{ label: "Job posted", value: posted.calls }] : []),
      ]} />
      <p className="mt-4 pt-3 border-t text-sm flex justify-between"><span className="text-muted-foreground">New openings in those posts</span><span className="tabular-nums">{fmtInt(num(d, "newOpenings"))}</span></p>
    </Section>
  );
}

function CountList({ title, description, rows, info, empty = "Nothing recorded in this range." }: { title: string; description: string; rows: { label: string; count: number }[]; info: string; empty?: string }) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  const shown = rows.slice(0, 10);
  return (
    <Section title={title} description={description} info={info}>
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : (
        <ul className="space-y-2">
          {shown.map((r) => (
            <li key={r.label} className="space-y-1">
              <div className="flex justify-between text-sm"><span>{r.label}</span><span className="tabular-nums">{fmtInt(r.count)} <span className="text-xs text-muted-foreground">{fmtPct(ratio(r.count, total))}</span></span></div>
              <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-chart-5" style={{ width: `${total ? (r.count / total) * 100 : 0}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Tile({ label, value, sub, info, className }: { label: string; value: string; sub?: string; info: string; className?: string }) {
  return (
    <div className={cn("min-w-0 bg-card p-3", className)}>
      <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">{label}<InfoTip label={label}>{info}</InfoTip></p>
      <p className="mt-1 font-display text-xl font-bold tabular-nums text-brand-navy sm:text-2xl">{value}</p>
      {sub ? <p className="mt-1 text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

function Applications({ kkb }: { kkb?: AggregatePayload }) {
  const k = kkb?.metrics;
  const calls = num(k, "totalCalls");
  const apps = applicationsOf(k);
  const callsWithApp = num(k, "applicationsTotal");
  return (
    <Section title="Job applications on calls (KKB)" info="Applications made by talking to the bot. In-app applications are in the Blue Dotted profiles panel." description="Applications job seekers made through the bot during calls in this range.">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-5">
        <Tile label="Calls made" info="Every KKB call dialled in the selected dates, answered or not." value={fmtInt(calls)} sub={`${fmtInt(num(k, "answeredCalls"))} answered`} />
        <Tile label="Applications submitted" info="Total jobs applied to on KKB calls. One call where a person applies to three jobs adds 3." value={apps == null ? "Not reported" : fmtInt(apps)} sub="Every job applied to, summed" />
        <Tile label="Calls with an application" info="Answered KKB calls with at least one application, submitted or blocked." value={fmtInt(callsWithApp)} sub={`${fmtPct(ratio(callsWithApp, num(k, "answeredCalls")))} of answered calls`} />
        <Tile label="Applications per call" info="Applications submitted ÷ calls made. The line below divides by answered calls instead." value={apps != null && calls ? (apps / calls).toFixed(2) : "–"} sub={`${apps != null && num(k, "answeredCalls") ? (apps / num(k, "answeredCalls")).toFixed(2) : "–"} per answered call`} />
        <Tile className="col-span-2 lg:col-span-1" label="People who applied on a call" info="Different people (phone numbers) who applied to at least one job on a KKB call." value={fmtInt(num(k, "appliedSeekers"))} sub={`of ${fmtInt(num(k, "answeredSeekers"))} people who answered`} />
      </div>
    </Section>
  );
}

function useProfiles(state: string, range: Range) {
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
  // The bot-call counts come from the voice reads, so they must be loaded too.
  const loading = reads.some((q) => q.isLoading);
  const failed = reads.find((q) => q.isError);
  const t = profileTotals(all.map((q) => q.data));
  const v = profileTotals(voice.map((q) => q.data));
  const where = instances.map((i) => (i === "UP" ? "Uttar Pradesh" : "Karnataka")).join(" + ");
  // Ghaziabad is not read on its own here: the count covers the whole state.
  const widerArea = state === "GZB" ? "all of Uttar Pradesh" : undefined;
  return { loading, failed, t, v, where, widerArea };
}
type ProfilesRead = ReturnType<typeof useProfiles>;

function Profiles({ p }: { p: ProfilesRead }) {
  const { loading, failed, t, v, where } = p;
  return (
    <Section title="Blue Dotted profiles" info="Counts from the Blue Dots app, the same read as People & Jobs, for people who joined in the selected dates." description={`Job seekers who joined Blue Dots in this range, ${where}. Same counts as People & Jobs.`}>
      {failed ? <p className="text-sm text-muted-foreground">Profiles could not load. Refresh to try again.</p> : loading ? <Skeleton className="h-24" /> : (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-6">
          <Tile label="Joined Blue Dots" info="Job seekers who created a Blue Dots account in the selected dates, any channel." value={fmtInt(t.joined)} sub="Unique job seekers" />
          <Tile label="Joined through a bot call" info="Of those, people whose account was created through a voice bot call." value={fmtInt(v.joined)} sub={`${fmtPct(ratio(v.joined, t.joined))} of everyone who joined`} />
          <Tile label="Started a profile" info="People who started a profile (live or draft), from the ones who joined in these dates." value={fmtInt(t.profiles)} sub="Live or draft profile" />
          <Tile label="Live job seekers" info="People from this group with a published profile employers can see. Someone with two profiles counts once. Same as Joined and live now on People & Jobs." value={fmtInt(t.live)} sub={`${fmtPct(ratio(t.live, t.joined))} of joined`} />
          <Tile label="Profiles with a location" info="Live profiles where the person gave a real location instead of the default area. Counts profiles, so one person with two live profiles counts twice." value={fmtInt(t.withLocation)} sub={`${fmtPct(ratio(t.withLocation, t.liveCounted))} of live profiles`} />
          <Tile label="Applied in the app" info="People from this group who applied to a job inside the Blue Dots app, any time." value={fmtInt(t.appliedInApp)} sub="Of those who joined, applied on Blue Dots" />
        </div>
      )}
    </Section>
  );
}
