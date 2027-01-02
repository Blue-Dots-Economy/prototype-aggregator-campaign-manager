import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { Map as MapIcon } from "lucide-react";
import { KpiRowSkeleton } from "./ui";
import { PageHeader, PresentButton } from "./ui";
import { Panel } from "./ui";
import { EmptyState, ErrorState, MapBoundary, PanelSkeleton } from "./ui";
import { dataUpTo, fmtDateTime, plural } from "./format";
import { Button } from "@/components/ui/button";
import { newestFor, type MarketData } from "./datasets";
import { useMarketData } from "./hooks";
import type { MarketSearch } from "./search";
import { demandWord, useMarketView, type MarketView } from "./view";
import { ageLabel } from "./lib/logic";
import { MarketFilters } from "./MarketFilters";
import { MarketKpis } from "./MarketKpis";
import { MarketsTable } from "./MarketsTable";
import { WhereToAct } from "./WhereToAct";
import { WorkTable } from "./WorkTable";

// MapLibre + turf (~1 MB): the numbers and tables show while the map loads.
const MarketMap = React.lazy(() => import("./MarketMap").then((m) => ({ default: m.MarketMap })));

type Props = { search: MarketSearch; onSearch: (next: MarketSearch) => void };

/**
 * Market map: where Blue Dots has job seekers and where it has jobs, market by market, from the
 * live Blue Dots tables. Filters, four numbers, the map with what to act on, then the tables.
 */
export function MarketMapPage({ search, onSearch }: Props) {
  const q = useMarketData();
  const mv = useMarketView(q.data, search);
  const set = (patch: Partial<MarketSearch>) => onSearch({ ...search, ...patch });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Market map"
        description={
          q.data
            ? `Where job seekers and jobs meet, market by market. ${dataUpTo(newestFor(q.data.newest, search.district))} Worked out ${fmtDateTime(q.data.computedAt)}.`
            : "Where job seekers and jobs meet, market by market."
        }
        actions={<PresentButton />}
        toolbar={
          <MarketFilters value={search} roleOptions={mv?.roleOptions ?? []} onChange={set} />
        }
      />
      {q.isError ? (
        // The raw server message is internal wording: the console has it, the screen does not.
        <ErrorState title="Couldn't load the market numbers" onRetry={() => q.refetch()} />
      ) : !q.data || !mv ? (
        // A role from the URL needs the kinds of work: never show all-roles numbers under it.
        <Loading />
      ) : (
        <Overview data={q.data} mv={mv} search={search} set={set} />
      )}
    </div>
  );
}

function Overview({
  data,
  mv,
  search,
  set,
}: {
  data: MarketData;
  mv: MarketView;
  search: MarketSearch;
  set: (patch: Partial<MarketSearch>) => void;
}) {
  const navigate = useNavigate();
  const { result: r, view, role } = mv;
  if (!r.markets.some((m) => !m.isRest))
    return <EmptyState icon={MapIcon} title={`No markets set up for ${view.district}`} />;
  // Nothing to compare: every market would read 0 and look like a supply pocket.
  if (r.demand === 0)
    return (
      <EmptyState
        icon={MapIcon}
        title={`No ${demandWord(view)} ${role ? `for ${role} ` : ""}in ${view.district}${view.age === "all" ? "" : ` in the ${ageLabel(view.age).toLowerCase()}`}`}
        description="Every market would show 0, so there is nothing to compare."
        action={
          role || view.age !== "all" ? (
            <Button variant="outline" onClick={() => set(role ? { role: "" } : { age: "all" })}>
              {role ? "Show all kinds of work" : "Show all live postings"}
            </Button>
          ) : undefined
        }
      />
    );
  return (
    <>
      <MarketKpis data={data} mv={mv} />
      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        <Panel
          flush
          className="lg:col-span-2"
          title="Map"
          description={restNote(r, view)}
        >
          <div className="relative h-[480px] sm:h-[520px] lg:h-[clamp(520px,calc(100svh-17rem),600px)]">
            <MapBoundary>
              <React.Suspense fallback={<div className="absolute inset-0 animate-pulse bg-muted" />}>
                <MarketMap
                  result={r}
                  view={view}
                  selected=""
                  onSelect={(id) =>
                    id && navigate({ to: "/results/market-map/$marketId", params: { marketId: id }, search })
                  }
                />
              </React.Suspense>
            </MapBoundary>
          </div>
        </Panel>
        <WhereToAct mv={mv} search={search} />
      </div>
      <MarketsTable mv={mv} search={search} />
      <WorkTable data={data} mv={mv} onPick={(role) => set({ role })} />
    </>
  );
}

/** The cards leave out places beyond every market circle; say how many, so the cards and the totals reconcile. */
function restNote(r: MarketView["result"], view: MarketView["view"]) {
  const rest = r.markets.find((m) => m.isRest);
  const extra = rest && (rest.seekers || rest.demand)
    ? ` ${plural(rest.seekers, "seeker")} and ${plural(rest.demand, demandWord(view, false))} sit outside every market circle, so they are in the totals but not on a card.`
    : "";
  return `Each card is one micro-market.${extra}`;
}

function Loading() {
  return (
    <>
      <KpiRowSkeleton />
      <div className="grid gap-4 lg:grid-cols-3">
        <PanelSkeleton className="h-[480px] sm:h-[520px] lg:col-span-2" />
        <PanelSkeleton />
      </div>
      <PanelSkeleton />
    </>
  );
}
