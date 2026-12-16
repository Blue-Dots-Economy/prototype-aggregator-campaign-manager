import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { PageHeader } from "@/components/explain/PageHeader";
import { ErrorState } from "@/components/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FreshnessChip } from "@/components/v2/FreshnessChip";
import { PeriodBar } from "@/components/v2/PeriodBar";
import { Stat } from "@/components/v2/Stat";
import { NeedsList } from "@/components/v2/home/NeedsList";
import { OneLiner } from "@/components/v2/home/OneLiner";
import { useBots, useCalls, useIssues, useLiveBatches, useRegistry, useSync, voicemailByAgent } from "@/components/v2/home/queries";
import { periodRange, type PeriodKey } from "@/lib/period";
import { agentCity } from "@/lib/results-cities";
import { answeredCalls, rateLabel } from "@/lib/v2/bots-funnel";
import { CITIES, cityCalls, type CitySlug } from "@/lib/v2/city-rollup";
import { homeCalls } from "@/lib/v2/home-calls";
import { rankNeeds } from "@/lib/v2/home-needs";
import { homeSearch } from "@/lib/v2/home-period";
import type { RegistryCounts } from "@/lib/v2/home-registry";

export const Route = createFileRoute("/home")({
  validateSearch: homeSearch,
  head: () => ({ meta: [
    { title: "Home | Blue Dots Dashboard" },
    { name: "description", content: "Did the last period go well, and what needs attention today." },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: HomePage,
});

const num = (n: number) => n.toLocaleString("en-IN");
const KEYS = ["liveSeekers", "liveSeekersPrev", "draftSeekers", "liveJobs", "liveJobsPrev", "draftJobs", "applications", "applicationsPrev"] as const;

function HomePage() {
  const { period = "last_30_days", city } = Route.useSearch();
  const navigate = Route.useNavigate();
  const range = useMemo(() => periodRange(period, new Date()), [period]);
  const setPeriod = (k: PeriodKey) => navigate({ to: ".", search: (prev) => ({ ...prev, period: k }), replace: true });
  const setCity = (c: CitySlug | undefined) => navigate({ to: ".", search: (prev) => ({ ...prev, city: c }), replace: true });
  // The chosen city, or both; every section below follows it.
  const shown = city ? [CITIES[city]] : Object.values(CITIES);
  const code = city ? CITIES[city].code : undefined;

  const { overview, calls } = useCalls({ from: range.from, to: range.to, ...(code ? { city: code } : {}) });
  const registry = useRegistry(range);
  const bots = useBots();
  const issues = useIssues();
  const sync = useSync();
  const batches = useLiveBatches();

  const cities = registry.data ? shown.map((c) => ({ city: c, r: registry.data.cities[c.instance] })) : [];
  const okCounts = cities.flatMap(({ r }) => (r.ok ? [r.counts] : []));
  const total = okCounts.length ? (Object.fromEntries(KEYS.map((k) => [k, okCounts.reduce((s, c) => s + c[k], 0)])) as RegistryCounts) : null;
  const failed = cities.filter(({ r }) => !r.ok).map(({ city }) => city.label);

  const voicemail = voicemailByAgent(calls.data?.now.agents);
  const agents = overview.data?.agents ?? [];
  const tiles = overview.data && calls.data ? homeCalls(agents, voicemail, code ? [code] : null) : null;

  const needs = useMemo(() => rankNeeds({
    now: Date.now(),
    sync: sync.data ? { lastSuccess: sync.data.lastSuccess, agents: sync.data.agents, sheets: sync.data.sheets } : null,
    batches: batches.data?.batches ?? [],
    issues: issues.data?.issues ?? [],
  }), [sync.data, batches.data, issues.data]);
  const needsLoading = sync.isPending || batches.isPending || issues.isPending;

  const fresh = [
    ...(sync.data ? [{ label: "Raya calls", at: sync.data.lastSuccess }, ...sync.data.sheets.map((s) => ({ label: `${s.program.toUpperCase()} sheet`, at: s.last_synced_at }))] : []),
    ...(registry.data ? [{ label: "Blue Dots registry", at: registry.data.asOf }] : []),
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Home"
        purpose="Did the period go well, and what needs you today."
        sources={["mastersheet", "raya"]}
        asOf={`${range.label}: ${range.from === range.to ? range.from : `${range.from} to ${range.to}`}, compared with ${range.prevFrom === range.prevTo ? range.prevFrom : `${range.prevFrom} to ${range.prevTo}`} (IST)`}
        actions={fresh.length ? <FreshnessChip sources={fresh} /> : undefined}
        toolbar={
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <PeriodBar value={period} onChange={setPeriod} />
            <ToggleGroup type="single" size="sm" variant="outline" value={city ?? "all"} onValueChange={(v) => { if (v) setCity(v === "all" ? undefined : (v as CitySlug)); }} aria-label="City">
              <ToggleGroupItem value="all" className="text-xs">All cities</ToggleGroupItem>
              {Object.values(CITIES).map((c) => <ToggleGroupItem key={c.slug} value={c.slug} className="text-xs">{c.label}</ToggleGroupItem>)}
            </ToggleGroup>
          </div>
        }
      />

      <section aria-labelledby="headline" className="space-y-2">
        <h2 id="headline" className="sr-only">Headline numbers</h2>
        {registry.isError ? (
          <ErrorState title="Registry numbers could not load" message={registry.error.message} onRetry={() => void registry.refetch()} />
        ) : !total ? (
          registry.data ? <p className="text-sm text-muted-foreground">The Blue Dots registry could not be read for either city.</p> : <div className="grid gap-3 sm:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28" />)}</div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Live seekers" value={total.liveSeekers} previous={total.liveSeekersPrev} kind="count" n={total.liveSeekers} source="mastersheet" />
              <Stat label="Live jobs" value={total.liveJobs} previous={total.liveJobsPrev} kind="count" n={total.liveJobs} source="mastersheet" />
              <Stat label={`Applications, ${range.label.toLowerCase()}`} value={total.applications} previous={total.applicationsPrev} kind="count" n={total.applications} source="mastersheet" />
            </div>
            <p className="text-xs text-muted-foreground">
              {`Live seekers counts people in each city, not profiles: one person can hold several. Pipeline, not counted above: ${num(total.draftSeekers)} seekers with only draft profiles and ${num(total.draftJobs)} draft jobs. The change on live counts is the people and jobs live today that were created this period. Anything taken down since is not in either number.`}
              {failed.length > 0 && <span className="text-amber-700 dark:text-amber-400">{` ${failed.join(" and ")} could not be read, so totals leave it out.`}</span>}
            </p>
          </>
        )}
      </section>

      <section aria-labelledby="home-calls" className="space-y-2">
        <h2 id="home-calls" className="text-base font-semibold">Calls</h2>
        {overview.isError || calls.isError ? <p className="text-sm text-muted-foreground">{`Call numbers could not load: ${(overview.error ?? calls.error)?.message}`}</p> : !tiles ? <div className="grid gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div> : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Calls" value={tiles.calls} kind="count" n={tiles.calls} source="raya" />
            <Stat label="Answered" value={tiles.calls ? tiles.answered / tiles.calls : null} kind="rate" n={tiles.calls} source="raya" />
            <Stat label="Applied" value={tiles.applied} kind="count" n={tiles.answered} source="raya" />
            <Stat label="New jobs posted" value={tiles.newJobs} kind="count" n={tiles.answered} source="raya" />
          </div>
        )}
        <Link to="/calls" search={{ from: range.from, to: range.to, ...(code ? { city: code } : {}) }} className="inline-block text-sm font-medium text-brand underline-offset-4 hover:underline">Full call report</Link>
      </section>

      <section aria-labelledby="needs" className="space-y-2">
        <h2 id="needs" className="text-base font-semibold">Needs you</h2>
        {needsLoading ? <Skeleton className="h-24" /> : <NeedsList needs={needs} />}
        {sync.isError && <p className="text-xs text-muted-foreground">Sync health could not load, so stale sources and empty Raya bots are not checked here.</p>}
        {batches.data?.error && <p className="text-xs text-muted-foreground">{`Live batches could not be read from Raya: ${batches.data.error}`}</p>}
        {issues.isError && <p className="text-xs text-muted-foreground">Bot Doctor issues could not load.</p>}
      </section>

      <section aria-labelledby="cities" className="space-y-2">
        <h2 id="cities" className="text-base font-semibold">Cities</h2>
        <ul className="divide-y rounded-xl border bg-card">
          {shown.map((c) => {
            const r = registry.data?.cities[c.instance];
            const callsLine = overview.data && calls.data ? (() => {
              const cc = cityCalls(agents, voicemail, c.code);
              return cc.calls ? `${num(cc.calls)} calls, ${rateLabel(cc.answered, cc.calls)} answered, ${num(cc.applied)} applied on calls` : "no Raya calls in this period";
            })() : "calls loading";
            const regLine = !r ? "registry loading" : r.ok ? `${num(r.counts.liveSeekers)} live seekers, ${num(r.counts.liveJobs)} live jobs, ${num(r.counts.applications)} applications` : "registry could not be read";
            return <OneLiner key={c.slug} to="/city/$city" params={{ city: c.slug }} search={{ period }} name={c.label}>{`${callsLine} · ${regLine}`}</OneLiner>;
          })}
        </ul>
      </section>

      <section aria-labelledby="bots" className="space-y-2">
        <h2 id="bots" className="text-base font-semibold">Bots</h2>
        {bots.isError ? <p className="text-sm text-muted-foreground">The bot list could not load.</p> : !bots.data ? <Skeleton className="h-24" /> : bots.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No bots are registered. Add them in Settings.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {bots.data.filter((b) => !code || agentCity(b) === code).map((b) => {
              const a = agents.find((x) => x.agent_id === b.agent_id);
              const city = agentCity(b);
              const tag = [b.program.toUpperCase(), city ? Object.values(CITIES).find((c) => c.code === city)?.label : null].filter(Boolean).join(", ");
              let line = overview.data && calls.data ? "no calls in this period" : "loading";
              if (a && a.calls && calls.data) {
                const ans = answeredCalls(a.connected, voicemail[a.agent_id] ?? 0);
                const outcome = b.program === "kkb" ? `${num(a.applied)} applied` : `${num(a.counts["New job posted"] ?? 0)} new jobs posted`;
                line = `${num(a.calls)} calls, ${rateLabel(ans, a.calls)} answered, ${outcome}`;
              }
              return <OneLiner key={b.agent_id} to="/bots/$bot" params={{ bot: b.agent_id }} search={{ period }} name={b.name} tag={tag}>{line}</OneLiner>;
            })}
          </ul>
        )}
        {overview.isError && <p className="text-xs text-muted-foreground">{`Call numbers could not load: ${overview.error.message}`}</p>}
      </section>
    </div>
  );
}
