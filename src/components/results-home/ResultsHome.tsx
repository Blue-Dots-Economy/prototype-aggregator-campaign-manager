// Pilot Results page: the bluedotsdashboard Results layout (headline numbers, daily trend, what
// moved, recent campaigns, cities, one panel per bot program, why calls ended) on the same
// campaign data as Campaign Overview, plus applications and Blue Dotted profiles. Location quality
// on calls (pincode, landmark) needs the Raya call copy, which is empty in this project.
import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiStrip, KpiTile, Section, Step } from "./KpiStrip";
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
  storySummary, countsOf, dailyOf, instancesFor, istInstants, profileTotals, lastDays, movedRows, num, pctChange, pointsChange, previousRange, ratio, recentCampaigns,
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

export function ResultsHome() {
  const [value, setValue] = useState<OverviewFilterValue>(blank);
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

  const profiles = useProfiles(value.state, range);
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
        {/* Clearing the dates goes back to the last 30 days, which is what the page shows. */}
        <OverviewFilters value={value} onChange={(v) => setValue(v.dateFrom || v.dateTo ? v : { ...v, dateFrom: blank().dateFrom, dateTo: blank().dateTo })} showChannel />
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
        <div className="rounded-xl border bg-card p-4">
          <div className="py-10 text-center space-y-3">
            <p className="text-sm font-medium">No calls match these filters</p>
            <p className="text-xs text-muted-foreground">Widen the date range or clear the filters.</p>
            <Button size="sm" variant="outline" onClick={() => setValue(blank())}>Clear filters</Button>
          </div>
        </div>
      ) : (
        <>
          <Story now={now.data} prev={before.data} deltaLabel={`vs ${fmtDate(prev.from)} – ${fmtDate(prev.to)}`} profiles={profiles}
            prevReady={!!before.kkb.data && !!before.dkb.data}
            cities={allCities ? <CitySplit gzb={gzb.data} ka={ka.data} loading={!gzb.kkb.data || !ka.kkb.data} onPick={(state) => setValue({ ...value, state })} /> : null}
            campaigns={<RecentCampaigns rows={recentCampaigns({ kkb: kkbList.data, dkb: dkbList.data })} loading={kkbList.isLoading || dkbList.isLoading} />} />
        </>
      )}
    </div>
  );
}

const STEPS = [
  { id: "reach", label: "Reach" }, { id: "conversation", label: "Conversation" }, { id: "intent", label: "Intent" },
  { id: "applications", label: "Applications" }, { id: "profiles", label: "Blue Dots profiles" }, { id: "employers", label: "Employers" },
  { id: "changes", label: "What changed" }, { id: "campaigns", label: "Campaigns" },
];

/** The page as one story: what happened in the period, then each step of a person's path, then what changed and why. */
function Story({ now, prev, deltaLabel, profiles, prevReady, cities, campaigns }: {
  now: Partial<Record<Program, AggregatePayload>>; prev: Partial<Record<Program, AggregatePayload>>; deltaLabel: string;
  profiles: ProfilesRead; prevReady: boolean; cities: React.ReactNode; campaigns: React.ReactNode;
}) {
  const kkb = now.kkb; const dkb = now.dkb;
  const k = kkb?.metrics; const d = dkb?.metrics;
  const daily = dailyOf([kkb, dkb]);
  const calls = num(k, "totalCalls") + num(d, "totalCalls");
  const answered = num(k, "answeredCalls") + num(d, "answeredCalls");
  const apps = num(k, "totalApplications"); const callsWithApp = num(k, "applicationsTotal");
  const appsKnown = typeof k?.totalApplications === "number" && !(apps === 0 && callsWithApp > 0);
  const profilesReady = !profiles.loading && !profiles.failed;
  const lines = storySummary({
    calls, answered, people: num(k, "seekers"), engagedCalls: num(k, "engagedCalls"), kkbAnswered: num(k, "answeredCalls"),
    highIntent: num(k, "highIntentSeekers"), appliedPeople: num(k, "appliedSeekers"), applications: apps, applicationsKnown: appsKnown,
    joined: profilesReady ? profiles.t.joined : null, joinedByCall: profilesReady ? profiles.v.joined : null,
    jobsPosted: num(d, "newJobsPosted"), openings: num(d, "newOpenings"),
  });
  const drops = countsOf([kkb?.aggregates.drops ?? [], dkb?.aggregates.drops ?? []], (r) => r.reason, (r) => r.count);
  const topDrop = drops[0];
  const engagedRate = ratio(num(k, "engagedCalls"), num(k, "answeredCalls"));
  const conv = ratio(num(k, "appliedSeekers"), num(k, "answeredSeekers"));
  return (
    <>
      <section aria-labelledby="glance-title" className="space-y-4">
        <div className="rounded-xl border bg-card p-4 sm:p-5">
          <h2 id="glance-title" className="font-display text-base font-semibold text-brand-navy">This period at a glance</h2>
          <ul className="mt-2 space-y-1.5 text-sm leading-relaxed">
            {lines.map((l) => <li key={l} className="flex gap-2"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-navy" />{l}</li>)}
          </ul>
          <nav aria-label="Steps on this page" className="mt-4 flex flex-wrap gap-1.5 border-t pt-3">
            {STEPS.map((s, i) => (
              <a key={s.id} href={`#${s.id}`} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-foreground">
                {i + 1}. {s.label}
              </a>
            ))}
          </nav>
        </div>
        <KpiRow now={now} prev={prev} daily={daily} deltaLabel={deltaLabel} />
      </section>

      <div className="pt-4">
        <Step n={1} id="reach" eyebrow="Step 1 · Reach"
          title={`${fmtInt(calls)} calls, ${fmtPct(ratio(answered, calls))} answered`}
          lede="Everything starts with a call. How many went out, how many people picked up, and how that moved day by day.">
          <DailyChart daily={daily} />
        </Step>

        <Step n={2} id="conversation" eyebrow="Step 2 · Conversation"
          title={engagedRate == null ? "No job seeker calls were answered" : `${fmtPct(engagedRate)} of answered job seeker calls became a real conversation`}
          lede={topDrop ? `Most calls that ended early ended with "${topDrop.label}" (${fmtInt(topDrop.count)} calls). Fixing the top reason is the quickest way to more conversations.` : "Once someone answers, does the bot keep them talking? And when a call ends early, why?"}>
          <CountList title="Why calls ended" description="Drop reasons on calls that did not finish, both programs." rows={drops}
            info="The reason recorded when a call ended early. % is the share of all calls with a reason." />
          <CountList title="Call outcomes (KKB)" description="How each answered job seeker call ended."
            rows={countsOf([kkb?.aggregates.outcomes ?? []], (r) => r.outcome, (r) => r.count)}
            info="The final outcome the bot recorded on each KKB call, for example applied, not interested, call back." />
        </Step>

        <Step n={3} id="intent" eyebrow="Step 3 · Intent"
          title={`${fmtInt(num(k, "highIntentSeekers"))} people clearly want a job now`}
          lede="The bot scores how keen each person is and asks about their work today. High intent (score 5 or more) is who to help first.">
          <div className="grid gap-3 lg:grid-cols-2">
            <CountList title="Intent score (KKB)" description="How keen people were to get a job, scored on the call."
              rows={countsOf([kkb?.aggregates.intents ?? []], (r) => `Score ${r.score}`, (r) => r.count)}
              info="Intent score the bot gave each answered job seeker call. 5 or more = high intent." />
            <CountList title="Job status (KKB)" description="What people said about their work today."
              rows={countsOf([kkb?.aggregates.jobStatus ?? []], (r) => r.status, (r) => r.count)}
              info="Current job status people told the job seeker bot, for example unemployed or working." />
          </div>
        </Step>

        <Step n={4} id="applications" eyebrow="Step 4 · Applications"
          title={appsKnown ? `${fmtInt(num(k, "appliedSeekers"))} people applied to ${fmtInt(apps)} jobs on a call` : `${fmtInt(num(k, "appliedSeekers"))} people applied to a job on a call`}
          lede={conv == null ? "The goal of every job seeker call: an application." : `That is ${fmtPct(conv)} of the people who answered. The funnel shows where the rest dropped off.`}>
          <Applications kkb={kkb} />
          <SeekerFunnel kkb={kkb} />
        </Step>

        <Step n={5} id="profiles" eyebrow="Step 5 · Blue Dots profiles"
          title={profilesReady ? `${fmtInt(profiles.t.joined)} people joined Blue Dots` : "People who joined Blue Dots"}
          lede="A Blue Dots profile lets employers find a person even after the call. A real location is what matches them to nearby jobs.">
          <Profiles p={profiles} />
          <LocationCaptured />
        </Step>

        <Step n={6} id="employers" eyebrow="Step 6 · Employers"
          title={`Employers posted ${fmtInt(num(d, "newJobsPosted"))} new jobs with ${fmtInt(num(d, "newOpenings"))} openings`}
          lede="The other side of the market: job provider (DKB) bots call employers to confirm and collect jobs for seekers to apply to.">
          <ProviderFunnel dkb={dkb} />
        </Step>

        <Step n={7} id="changes" eyebrow="Step 7 · What changed"
          title="Against the previous period, and by city"
          lede="Which program moved the numbers since the same number of days just before, and how the two cities compare.">
          <WhatMoved now={now} prev={prev} ready={prevReady} />
          {cities}
          <CountList title="Calls by region" description="Where the calls went, both programs."
            rows={countsOf([kkb?.aggregates.regions ?? [], dkb?.aggregates.regions ?? []], (r) => r.region, (r) => r.count)}
            info="Calls grouped by the region recorded on the contact." />
        </Step>

        <Step n={8} id="campaigns" eyebrow="Step 8 · Campaigns" last
          title="The campaigns behind these numbers"
          lede="Every campaign and day in the range, newest first. Open one for its own funnel and drop-offs.">
          {campaigns}
        </Step>
      </div>
    </>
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

function KpiRow({ now, prev, daily, deltaLabel }: { now: Partial<Record<Program, AggregatePayload>>; prev: Partial<Record<Program, AggregatePayload>>; daily: DayPoint[]; deltaLabel: string }) {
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
  const pct = (c: number, p: number) => (hasPrev ? pctChange(c, p) : null);
  const pts = (c: number | null, p: number | null) => (hasPrev ? pointsChange(c, p) : null);
  const spark = (f: (x: DayPoint) => number) => (daily.length >= 2 ? daily.map(f) : undefined);
  const people = num(k, "seekers");
  const common = { deltaLabel };
  return (
    <KpiStrip>
      <KpiTile {...common} label="Total calls" value={fmtInt(calls)} delta={pct(calls, pCalls)} series={spark((x) => x.calls)} color={COLORS.calls}
        footnote={`${fmtInt(num(k, "totalCalls"))} job seeker (KKB), ${fmtInt(num(d, "totalCalls"))} employer (DKB)`}
        info={<>Every call the KKB and DKB bots made in the selected dates, answered or not, test calls left out. The change compares with the same number of days just before.</>} />
      <KpiTile {...common} label="Answered calls" value={fmtInt(answered)} delta={pct(answered, pAnswered)} series={spark((x) => x.answered)} color={COLORS.answered}
        footnote={`${fmtInt(calls - answered)} not answered`}
        info={<>Calls where someone picked up, KKB plus DKB.</>} />
      <KpiTile {...common} label="Connect rate" value={fmtPct(connect)} delta={pts(connect, pConnect)} deltaUnit="pp" color={COLORS.answered}
        series={spark((x) => (x.calls ? x.answered / x.calls : 0))}
        footnote={`${fmtInt(answered)} of ${fmtInt(calls)} calls answered`}
        info={<>Answered calls ÷ total calls. The change is in percentage points (pts).</>} />
      <KpiTile {...common} label="Unique people called (KKB)" value={fmtInt(people)}
        footnote={`${fmtInt(num(k, "answeredSeekers"))} of them answered`}
        info={<>Different phone numbers the job seeker bots called. One person called three times counts once.</>} />
      <KpiTile {...common} label="Engaged rate (KKB)" value={fmtPct(engaged)} notReported={engaged == null} delta={pts(engaged, pEngaged)} deltaUnit="pp" color={COLORS.engaged}
        series={spark((x) => (x.answered ? x.engaged / x.answered : 0))}
        footnote={`${fmtInt(num(k, "engagedCalls"))} of ${fmtInt(num(k, "answeredCalls"))} answered calls`}
        info={<>Answered job seeker calls where the person talked with the bot past the opening ÷ answered KKB calls.</>} />
      <KpiTile {...common} label="Calls with an application" value={fmtInt(num(k, "applicationsTotal"))} delta={pct(num(k, "applicationsTotal"), num(pk, "applicationsTotal"))}
        series={spark((x) => x.applied)} color={COLORS.applied}
        footnote={`${fmtPct(ratio(num(k, "applicationsTotal"), num(k, "answeredCalls")))} of answered KKB calls`}
        info={<>Answered KKB calls in which the person applied to at least one job. One call with three applications counts once; Applications submitted below has the full count.</>} />
      <KpiTile {...common} label="Conversion rate (KKB)" value={fmtPct(conv)} notReported={conv == null} delta={pts(conv, pConv)} deltaUnit="pp" color={COLORS.applied}
        footnote={`${fmtInt(num(k, "appliedSeekers"))} of ${fmtInt(num(k, "answeredSeekers"))} people who answered applied`}
        info={<>People who applied to a job on a call ÷ people who answered a KKB call. Counted in people, not calls.</>} />
      <KpiTile {...common} label="High intent seekers (KKB)" value={fmtInt(num(k, "highIntentSeekers"))} series={spark((x) => x.highIntent)} color={COLORS.engaged}
        footnote={`${fmtPct(ratio(num(k, "highIntentSeekers"), num(k, "answeredSeekers")))} of people who answered`}
        info={<>People whose intent score from the call was 5 or more, meaning they clearly want a job now.</>} />
      <KpiTile {...common} label="Avg talk time (KKB)" value={num(k, "answeredCalls") ? `${num(k, "avgDuration").toFixed(0)} s` : "–"}
        footnote="Answered job seeker calls only"
        info={<>Average length of answered job seeker calls, in seconds. Unanswered calls are left out.</>} />
      <KpiTile {...common} label="Jobs posted (DKB)" value={fmtInt(num(d, "newJobsPosted"))} delta={pct(num(d, "newJobsPosted"), num(pd, "newJobsPosted"))}
        footnote="Created on employer calls"
        info={<>New job posts employers created through the job provider (DKB) bot calls.</>} />
      <KpiTile {...common} label="New openings (DKB)" value={fmtInt(num(d, "newOpenings"))} delta={pct(num(d, "newOpenings"), num(pd, "newOpenings"))}
        footnote={`Across ${fmtInt(num(d, "newJobsPosted"))} new job posts`}
        info={<>Open positions in those new job posts. One post can have several openings.</>} />
      <KpiTile {...common} label="Productive calls (DKB)" value={fmtInt(num(d, "productiveCalls"))} delta={pct(num(d, "productiveCalls"), num(pd, "productiveCalls"))}
        footnote={`${fmtPct(ratio(num(d, "productiveCalls"), num(d, "totalCalls")))} of ${fmtInt(num(d, "totalCalls"))} DKB calls`}
        info={<>Job provider calls that produced something useful: a job post, an update or a confirmed hiring need.</>} />
    </KpiStrip>
  );
}

function DailyChart({ daily }: { daily: DayPoint[] }) {
  return (
    <Section title="Daily trend" info="Each line is a daily total for both programs. Applied counts calls with an application (KKB) plus DKB results." description="Calls, answered, engaged and applied per day, both programs.">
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
    </Section>
  );
}

function Delta({ cur, prev }: { cur: number; prev: number }) {
  const p = pctChange(cur, prev);
  return <span className={p == null ? "text-muted-foreground" : p >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>{fmtDelta(p)}</span>;
}

function WhatMoved({ now, prev, ready }: { now: Partial<Record<Program, AggregatePayload>>; prev: Partial<Record<Program, AggregatePayload>>; ready: boolean }) {
  const rows = useMemo(() => movedRows(now, prev), [now, prev]);
  return (
    <Section title="What moved" info="Each program now vs the same number of days just before. Connect rate change is in percentage points." description="Each program against the same number of days just before.">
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
    </Section>
  );
}

function RecentCampaigns({ rows, loading }: { rows: ReturnType<typeof recentCampaigns>; loading: boolean }) {
  return (
    <Section title="Recent campaigns" info="One row per campaign and day. Answered % = answered ÷ calls. Converted = calls with an application (KKB) or a result (DKB)." description="Newest first, both programs, in the selected range."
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
    </Section>
  );
}

function CitySplit({ gzb, ka, loading, onPick }: { gzb: Partial<Record<Program, AggregatePayload>>; ka: Partial<Record<Program, AggregatePayload>>; loading: boolean; onPick: (state: "GZB" | "KA") => void }) {
  const cities = [{ key: "GZB" as const, data: gzb }, { key: "KA" as const, data: ka }];
  return (
    <Section flush title="By city" info="The same numbers split by city. Ghaziabad = Hindi bots, Hubli-Dharwad = Kannada bots. Click a city to see only its results." description="Ghaziabad runs Hindi bots, Hubli-Dharwad Kannada bots. Click a city to filter the page.">
      {loading ? <Skeleton className="m-4 h-20" /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground"><tr className="text-left">
              <th className="px-4 py-2 font-medium">City</th><th className="px-4 py-2 font-medium text-right">Calls</th><th className="px-4 py-2 font-medium text-right">Connect rate</th>
              <th className="px-4 py-2 font-medium text-right">Engaged (KKB)</th><th className="px-4 py-2 font-medium text-right">Calls with an application</th>
              <th className="px-4 py-2 font-medium text-right">Jobs posted (DKB)</th><th className="px-4 py-2 font-medium text-right">Avg talk time (KKB)</th>
            </tr></thead>
            <tbody>
              {cities.map(({ key, data }) => {
                const k = data.kkb?.metrics; const d = data.dkb?.metrics;
                const calls = num(k, "totalCalls") + num(d, "totalCalls");
                const answered = num(k, "answeredCalls") + num(d, "answeredCalls");
                const missing = data.kkb?.missingSource || data.kkb?.error;
                return (
                  <tr key={key} className="border-t">
                    <td className="px-4 py-2">
                      <button type="button" onClick={() => onPick(key)} className="font-medium text-foreground hover:text-primary hover:underline">{CITY[key]}</button>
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
            No call-by-call records yet. These counts come from each call's captured answers, which fill in once the Raya call sync brings calls into this project (it has 0 calls today).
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
    <Section title="Job seeker funnel (KKB)" info="Each step counts different people. The % is the share of people called who reached that step." description="People at each step; share of people called.">
      <Stages rows={[
        { label: "Called", value: num(k, "seekers") },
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
  return (
    <Section title="Job provider funnel (DKB)" info="Each step counts calls. The % is the share of DKB calls that reached that step." description="Calls at each step; share of calls made.">
      <Stages rows={[
        { label: "Called", value: num(d, "totalCalls") },
        { label: "Answered", value: num(d, "answeredCalls") },
        { label: "Productive", value: num(d, "productiveCalls") },
        { label: "Jobs posted", value: num(d, "newJobsPosted") },
      ]} />
      <p className="mt-4 pt-3 border-t text-sm flex justify-between"><span className="text-muted-foreground">New openings in those posts</span><span className="tabular-nums">{fmtInt(num(d, "newOpenings"))}</span></p>
    </Section>
  );
}

function CountList({ title, description, rows, info }: { title: string; description: string; rows: { label: string; count: number }[]; info: string }) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  const shown = rows.slice(0, 10);
  return (
    <Section title={title} description={description} info={info}>
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">Nothing recorded in this range.</p> : (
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

function Tile({ label, value, sub, info }: { label: string; value: string; sub?: string; info: string }) {
  return (
    <div className="min-w-0 bg-card p-3">
      <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">{label}<InfoTip label={label}>{info}</InfoTip></p>
      <p className="mt-1 font-display text-xl font-bold tabular-nums text-brand-navy sm:text-2xl">{value}</p>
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
    <Section title="Job applications on calls (KKB)" info="Applications made by talking to the bot. In-app applications are in the Blue Dotted profiles panel." description="Applications job seekers made through the bot during calls in this range.">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-5">
        <Tile label="Calls made" info="Every KKB call in the selected dates, answered or not." value={fmtInt(calls)} sub={`${fmtInt(num(k, "answeredCalls"))} answered`} />
        <Tile label="Applications submitted" info="Total jobs applied to on KKB calls. One call where a person applies to three jobs adds 3." value={appsKnown ? fmtInt(apps) : "Not reported"} sub="Every job applied to, summed" />
        <Tile label="Calls with an application" info="Answered KKB calls with at least one application, submitted or blocked." value={fmtInt(callsWithApp)} sub={`${fmtPct(ratio(callsWithApp, num(k, "answeredCalls")))} of answered calls`} />
        <Tile label="Applications per call" info="Applications submitted ÷ calls made. The line below divides by answered calls instead." value={appsKnown && calls ? (apps / calls).toFixed(2) : "–"} sub={`${appsKnown && num(k, "answeredCalls") ? (apps / num(k, "answeredCalls")).toFixed(2) : "–"} per answered call`} />
        <Tile label="People who applied on a call" info="Different people (phone numbers) who applied to at least one job on a KKB call." value={fmtInt(num(k, "appliedSeekers"))} sub={`of ${fmtInt(num(k, "answeredSeekers"))} people who answered`} />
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
  const loading = all.some((q) => q.isLoading);
  const failed = all.find((q) => q.isError);
  const t = profileTotals(all.map((q) => q.data));
  const v = profileTotals(voice.map((q) => q.data));
  const where = instances.map((i) => (i === "UP" ? "Uttar Pradesh" : "Karnataka")).join(" + ");
  return { loading, failed, t, v, where };
}
type ProfilesRead = ReturnType<typeof useProfiles>;

function Profiles({ p }: { p: ProfilesRead }) {
  const { loading, failed, t, v, where } = p;
  return (
    <Section title="Blue Dotted profiles" info="Counts from the Blue Dots app, the same read as My Bluedots, for people who joined in the selected dates." description={`Job seekers who joined Blue Dots in this range, ${where}. Same counts as My Bluedots.`}>
      {failed ? <p className="text-sm text-muted-foreground">Profiles could not load: {(failed.error as Error | null)?.message ?? "unknown error"}</p> : loading ? <Skeleton className="h-24" /> : (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-6">
          <Tile label="Joined Blue Dots" info="Job seekers who created a Blue Dots account in the selected dates, any channel." value={fmtInt(t.joined)} sub="Unique job seekers" />
          <Tile label="Joined through a bot call" info="Of those, people whose account was created through a voice bot call." value={fmtInt(v.joined)} sub={`${fmtPct(ratio(v.joined, t.joined))} of everyone who joined`} />
          <Tile label="Profiles created" info="People who started a profile (live or draft), from the ones who joined in these dates." value={fmtInt(t.profiles)} sub="Live or draft profile" />
          <Tile label="Live profiles" info="Profiles that are published and visible to employers." value={fmtInt(t.live)} sub={`${fmtPct(ratio(t.live, t.joined))} of joined`} />
          <Tile label="Profiles with a location" info="Live profiles where the person gave a real location instead of the default area." value={fmtInt(t.withLocation)} sub={`${fmtPct(ratio(t.withLocation, t.liveCounted))} of live profiles`} />
          <Tile label="Applied in the app" info="People from this group who applied to a job inside the Blue Dots app, any time." value={fmtInt(t.appliedInApp)} sub="Of those who joined, applied on Blue Dots" />
        </div>
      )}
    </Section>
  );
}
