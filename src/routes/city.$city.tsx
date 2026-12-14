import { createFileRoute, notFound } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/explain/PageHeader";
import { ErrorState } from "@/components/EmptyState";
import { Panel } from "@/components/Panel";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { FreshnessChip } from "@/components/v2/FreshnessChip";
import { PeriodBar } from "@/components/v2/PeriodBar";
import { CityCalls } from "@/components/v2/city/CityCalls";
import { CityRegistry } from "@/components/v2/city/CityRegistry";
import { CitySupply } from "@/components/v2/city/CitySupply";
import { NotYet } from "@/components/v2/city/NotYet";
import { useCalls, useRegistry, useSync } from "@/components/v2/home/queries";
import { periodRange, type PeriodKey } from "@/lib/period";
import { agentCity } from "@/lib/results-cities";
import { CITIES, cityBySlug } from "@/lib/v2/city-rollup";
import { periodSearch } from "@/lib/v2/home-period";

export const Route = createFileRoute("/city/$city")({
  validateSearch: periodSearch,
  beforeLoad: ({ params }) => { if (!cityBySlug(params.city)) throw notFound(); },
  head: () => ({ meta: [
    { title: "City | Blue Dots Dashboard" },
    { name: "description", content: "One city's calls, registry, supply and demand, and data freshness." },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  notFoundComponent: () => <div className="rounded-md border p-6 text-sm">Unknown city. The app has data for Ghaziabad and Hubli-Dharwad only.</div>,
  component: CityPage,
});

const SECTIONS = [["calls", "Calls"], ["registry", "Registry"], ["supply", "Supply and demand"], ["not-yet", "Not available yet"], ["freshness", "Freshness"]] as const;
const istTime = (at: string | null) => (at ? new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) + " IST" : "never");

function CityPage() {
  const city = cityBySlug(Route.useParams().city)!;
  const other = CITIES[city.other];
  const { period = "yesterday" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [compare, setCompare] = useState(false);
  const range = useMemo(() => periodRange(period, new Date()), [period]);
  const setPeriod = (k: PeriodKey) => navigate({ to: ".", search: { period: k }, replace: true });

  const mine = useCalls({ from: range.from, to: range.to, city: city.code });
  const theirs = useCalls({ from: range.from, to: range.to, city: other.code }, compare);
  const registry = useRegistry(range);
  const sync = useSync();

  const botsHere = (sync.data?.agents ?? []).filter((a) => a.active && agentCity(a) === city.code);
  const fresh = [
    ...(sync.data ? [{ label: "Raya calls", at: sync.data.lastSuccess }] : []),
    ...(registry.data ? [{ label: "Blue Dots registry", at: registry.data.asOf }] : []),
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title={city.label}
        purpose={`Which lever to pull in ${city.label}: calls, registry, and jobs against applications.`}
        sources={["raya", "mastersheet"]}
        asOf={`${range.label}: ${range.from === range.to ? range.from : `${range.from} to ${range.to}`} (IST)`}
        actions={fresh.length ? <FreshnessChip sources={fresh} /> : undefined}
        toolbar={
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <PeriodBar value={period} onChange={setPeriod} />
            <div className="flex items-center gap-2">
              <Switch id="compare" checked={compare} onCheckedChange={setCompare} />
              <Label htmlFor="compare" className="text-sm">{`Compare with ${other.label}`}</Label>
            </div>
          </div>
        }
      />

      <nav aria-label="Jump to section" className="sticky top-0 z-10 -mx-1 flex gap-1 overflow-x-auto border-b bg-background/95 px-1 py-2 backdrop-blur">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">{label}</a>
        ))}
      </nav>

      <section id="calls" className="scroll-mt-16 space-y-3">
        <h2 className="text-base font-semibold">Calls</h2>
        {mine.overview.isError ? <ErrorState title="Calls could not load" message={mine.overview.error.message} onRetry={() => void mine.overview.refetch()} />
          : mine.calls.isError ? <ErrorState title="Calls could not load" message={mine.calls.error.message} onRetry={() => void mine.calls.refetch()} />
          : !mine.overview.data || !mine.calls.data ? <Skeleton className="h-64" />
          : <CityCalls city={city} overview={mine.overview.data} calls={mine.calls.data} compare={compare ? { label: other.label, code: other.code, overview: theirs.overview.data, calls: theirs.calls.data } : undefined} />}
      </section>

      <section id="registry" className="scroll-mt-16 space-y-3">
        <h2 className="text-base font-semibold">Registry</h2>
        {registry.isError ? <ErrorState title="Registry could not load" message={registry.error.message} onRetry={() => void registry.refetch()} />
          : !registry.data ? <Skeleton className="h-28" />
          : <CityRegistry label={range.label} mine={registry.data.cities[city.instance]} other={compare ? { label: other.label, r: registry.data.cities[other.instance] } : undefined} />}
      </section>

      <section id="supply" className="scroll-mt-16 space-y-3">
        <h2 className="text-base font-semibold">Supply and demand by role</h2>
        <CitySupply city={city} other={compare ? other : undefined} />
      </section>

      <section id="not-yet" className="scroll-mt-16 space-y-2">
        <h2 className="text-base font-semibold">Not available yet</h2>
        <NotYet title="Out-of-region seekers" needs="a state or district field on seeker profiles in the registry read, so seekers outside the city can be counted apart" />
        <NotYet title="Signal strength by department" needs="a department field on Blue Dots registrations" />
        <NotYet title="Events and venues" needs="a venue tag (Gram Panchayat, college or camp) on each registration" />
        <NotYet title="QR scans and form-to-call conversion" needs="QR scan and inbound form submission events stored in the app" />
      </section>

      <section id="freshness" className="scroll-mt-16 space-y-3">
        <h2 className="text-base font-semibold">Freshness</h2>
        <Panel>
          {sync.isError ? <p className="text-sm text-muted-foreground">Sync health could not load (it needs an admin login).</p> : !sync.data ? <Skeleton className="h-20" /> : (
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <dt className="text-muted-foreground">Raya calls, last sync</dt><dd className="tabular-nums">{istTime(sync.data.lastSuccess)}</dd>
              {botsHere.map((a) => (
                <div key={a.agent_id} className="contents">
                  <dt className="text-muted-foreground">{`${a.name}, last call`}</dt>
                  <dd className="tabular-nums">{`${istTime(a.last_call_at)}${a.raya_total === 0 ? ", Raya returns no calls" : ""}`}</dd>
                </div>
              ))}
              {sync.data.sheets.map((s) => (
                <div key={s.program} className="contents">
                  <dt className="text-muted-foreground">{`${s.program.toUpperCase()} campaign sheet, last sync`}</dt>
                  <dd className="tabular-nums">{istTime(s.last_synced_at)}</dd>
                </div>
              ))}
              <dt className="text-muted-foreground">Blue Dots registry and jobs</dt><dd>Read live when the page loads</dd>
            </dl>
          )}
        </Panel>
      </section>
    </div>
  );
}

