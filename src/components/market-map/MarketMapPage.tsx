import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { Info, Map as MapIcon } from "lucide-react";
import { KpiRowSkeleton } from "./ui";
import { PageHeader, PresentButton } from "./ui";
import { Panel } from "./ui";
import { EmptyState, ErrorState, MapBoundary, PanelSkeleton } from "./ui";
import { dataUpTo, fmtDateTime, plural } from "./format";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useFitScreen } from "@/hooks/use-fit-screen";
import { cn } from "@/lib/utils";
import { newestFor, type MarketData } from "./datasets";
import { useMarketData } from "./hooks";
import type { MarketSearch } from "./search";
import { demandWord, useMarketView, type MarketView } from "./view";
import { ageLabel } from "./lib/logic";
import { MarketFilters } from "./MarketFilters";
import { coverageNote, MarketKpis } from "./MarketKpis";
import { MarketsTable } from "./MarketsTable";
import { WhereToAct } from "./WhereToAct";
import { WorkTable } from "./WorkTable";

// MapLibre + turf (~1 MB): the numbers and tables show while the map loads.
const MarketMap = React.lazy(() => import("./MarketMap").then((m) => ({ default: m.MarketMap })));

type Props = { search: MarketSearch; onSearch: (next: MarketSearch) => void };

/**
 * Market map: where Blue Dots has job seekers and where it has jobs, market by market, from the
 * live Blue Dots tables. On a laptop the page fits one screen: filters, four numbers, then the map beside
 * what stands out and the tables, each scrolling inside its own box. Phones and short windows scroll as before.
 */
export function MarketMapPage({ search, onSearch }: Props) {
  const q = useMarketData();
  const mv = useMarketView(q.data, search);
  const set = (patch: Partial<MarketSearch>) => onSearch({ ...search, ...patch });
  const { ref, height } = useFitScreen<HTMLDivElement>();
  const fit = height != null;

  return (
    <div ref={ref} style={fit ? { height } : undefined} className={fit ? "flex flex-col gap-3" : "space-y-4"}>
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
        <Loading fit={fit} />
      ) : (
        <Overview data={q.data} mv={mv} search={search} set={set} fit={fit} />
      )}
    </div>
  );
}

function Overview({
  data,
  mv,
  search,
  set,
  fit,
}: {
  data: MarketData;
  mv: MarketView;
  search: MarketSearch;
  set: (patch: Partial<MarketSearch>) => void;
  fit: boolean;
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
  const note = coverageNote(data, mv);
  return (
    <>
      <MarketKpis data={data} mv={mv} compact={fit} />
      {!fit && note && <p className="text-sm text-muted-foreground">{note}</p>}
      {/* Map on the left; what stands out and the tables on the right, each scrolling inside its box. */}
      <div className={cn("grid gap-4", fit ? "min-h-0 flex-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]" : "lg:grid-cols-3 lg:items-start")}>
        <Panel
          flush
          className={cn(fit ? "flex min-h-0 flex-col" : "lg:col-span-2")}
          title="Map"
          description={restNote(r, view)}
          action={fit && note ? <NotOnMap text={note} /> : undefined}
        >
          <div className={cn("relative", fit ? "min-h-0 flex-1" : "h-[480px] sm:h-[520px] lg:h-[clamp(520px,calc(100svh-17rem),600px)]")}>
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
        {fit ? (
          <div className="flex min-h-0 flex-col gap-4">
            <WhereToAct mv={mv} search={search} fill />
            <Tables data={data} mv={mv} search={search} set={set} fit />
          </div>
        ) : (
          <WhereToAct mv={mv} search={search} />
        )}
      </div>
      {!fit && <Tables data={data} mv={mv} search={search} set={set} fit={false} />}
    </>
  );
}

/** One screen: Markets and Kinds of work share one box, a switch on top. Phones and short windows list both, as before. */
function Tables({
  data,
  mv,
  search,
  set,
  fit,
}: {
  data: MarketData;
  mv: MarketView;
  search: MarketSearch;
  set: (patch: Partial<MarketSearch>) => void;
  fit: boolean;
}) {
  const [show, setShow] = React.useState<"markets" | "work">("markets");
  const work = !!data.families && show === "work";
  if (!fit)
    return (
      <>
        <MarketsTable mv={mv} search={search} />
        <WorkTable data={data} mv={mv} onPick={(role) => set({ role })} />
      </>
    );
  return (
    <div className={cn("flex flex-col gap-2", fit && "min-h-0 flex-1")}>
      {data.families && (
        <SegmentedControl
          label="Table to show"
          value={show}
          onChange={setShow}
          options={[["markets", "Markets"], ["work", "Kinds of work"]]}
          className="self-start"
        />
      )}
      {work ? (
        <WorkTable data={data} mv={mv} onPick={(role) => set({ role })} fill={fit} />
      ) : (
        <MarketsTable mv={mv} search={search} fill={fit} />
      )}
    </div>
  );
}

/** What the map cannot show, one tap away instead of a paragraph above it. */
function NotOnMap({ text }: { text: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-11 gap-1 px-2 text-xs text-muted-foreground md:h-8">
          <Info className="size-3.5" aria-hidden /> Not on the map
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 text-sm leading-snug">{text}</PopoverContent>
    </Popover>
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

function Loading({ fit }: { fit: boolean }) {
  return (
    <>
      <KpiRowSkeleton />
      <div className={cn("grid gap-4", fit ? "min-h-0 flex-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]" : "lg:grid-cols-3")}>
        <PanelSkeleton className={fit ? "h-full" : "h-[480px] sm:h-[520px] lg:col-span-2"} />
        <PanelSkeleton className={fit ? "h-full" : undefined} />
      </div>
      {!fit && <PanelSkeleton />}
    </>
  );
}
