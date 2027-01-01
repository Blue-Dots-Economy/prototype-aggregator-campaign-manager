import * as React from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { ColumnDef } from "./DataTable";
import { ArrowLeft, MapPinOff } from "lucide-react";
import { KpiRowSkeleton } from "./ui";
import { DataTable } from "./DataTable";
import { KpiCard, KpiStrip } from "./ui";
import { PageHeader, PresentButton } from "./ui";
import { Panel } from "./ui";
import { EmptyState, ErrorState, PanelSkeleton } from "./ui";
import { StatusBadge } from "./ui";
import { dataUpTo, fmtInt } from "./format";
import { newestFor, type MarketData } from "./datasets";
import { useMarketData } from "./hooks";
import type { EmployerRow } from "./lib/families";
import { flowsFor, type Link as FlowLink, type MarketFlows } from "./lib/flows";
import { ageSuffix, demandField, fmt1, showPileWarning, type MarketResult } from "./lib/logic";
import { CENTRES, DISTRICTS, marketTag } from "./markets";
import type { MarketSearch } from "./search";
import { callText, callTone, useMarketView, type MarketView } from "./view";
import { MarketFilters } from "./MarketFilters";
import { MarketLink } from "./MarketLink";
import { WorkTable } from "./WorkTable";

// Google Maps + turf (~400 KB): the numbers and tables show while the map loads.
const MarketMap = React.lazy(() => import("./MarketMap").then((m) => ({ default: m.MarketMap })));

const R = { align: "right" } as const;

/** One micro-market: its numbers against the district, its area, kinds of work, employers and applications. */
export function MarketPage({ marketId, search }: { marketId: string; search: MarketSearch }) {
  const q = useMarketData();
  // A market belongs to one district: show it in its own, whatever the link said.
  const district =
    DISTRICTS.find(
      (d) => d === CENTRES.find((c) => marketId.startsWith(c.market_id.slice(0, 3)))?.district,
    ) ?? "Ghaziabad";
  const s: MarketSearch = { ...search, district, market: "" };
  const mv = useMarketView(q.data, s);
  const m = mv?.result.markets.find((x) => x.market_id === marketId);
  const back = (
    <Link
      to="/results/market-map"
      search={s}
      className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"
    >
      <ArrowLeft className="size-4" aria-hidden /> Market map
    </Link>
  );

  if (q.isError)
    return (
      <div className="space-y-4">
        <PageHeader eyebrow={back} title="Market" />
        <ErrorState
          title="Couldn't load the market numbers"
          error={q.error}
          onRetry={() => q.refetch()}
        />
      </div>
    );
  // A role from the URL needs the kinds of work: never show all-roles numbers under it.
  if (!q.data || !mv)
    return (
      <div className="space-y-4">
        <PageHeader eyebrow={back} title="Market" />
        <KpiRowSkeleton />
        <PanelSkeleton className="h-[380px]" />
      </div>
    );
  if (!m)
    return (
      <div className="space-y-4">
        <PageHeader eyebrow={back} title="Market not found" />
        <EmptyState
          icon={MapPinOff}
          title="This market is not in the list"
          description="Pick one from the market map."
        />
      </div>
    );
  return (
    <Market
      data={q.data}
      mv={mv}
      m={m}
      search={s}
      back={back}
    />
  );
}

function Market({
  data,
  mv,
  m,
  search,
  back,
}: {
  data: MarketData;
  mv: MarketView;
  m: MarketResult;
  search: MarketSearch;
  back: React.ReactNode;
}) {
  const navigate = useNavigate();
  const { view, result: r } = mv;
  const fresh = m[demandField(view.measure, "30d")] || 0;
  const flows = data.flows ? flowsFor(data.flows, m.market_id) : null;
  // With nothing to list, a side column beside the map is dead space: give the map the full row.
  const sideBySide = !!flows && (flows.out.total > 0 || flows.in.total > 0);
  const unit = view.measure === "openings" ? "Openings" : "Postings";
  const tag = [marketTag(m.market_id), m.localities].filter(Boolean).join(" — ");
  const of = mv.role ? ` · ${mv.role}` : "";
  const fresher = dataUpTo(newestFor(data.newest, view.district));
  const set = (patch: Partial<MarketSearch>) =>
    navigate({
      to: "/results/market-map/$marketId",
      params: { marketId: m.market_id },
      search: { ...search, ...patch },
    });
  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={back}
        title={m.isRest ? `Rest of ${view.district}` : m.market}
        description={
          (tag || mv.role || fresher) && (
            <>
              {tag}
              {/* Every number on this page is for the picked kind of work only: say so. */}
              {mv.role && (
                <span className="block">
                  Kind of work: {mv.role} ·{" "}
                  <MarketLink id={m.market_id} search={{ ...search, role: "" }}>
                    Show all kinds of work
                  </MarketLink>
                </span>
              )}
              {fresher && <span className="block">{fresher}</span>}
            </>
          )
        }
        toolbar={
          <MarketFilters value={search} roleOptions={mv.roleOptions} onChange={set} hideDistrict />
        }
        actions={
          <>
            {m.isRest ? null : <StatusBadge tone={callTone(m.call)}>{callText(m.call)}</StatusBadge>}
            <PresentButton />
          </>
        }
      />
      {showPileWarning(m) && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
          {fmt1(m.pile!)}% of these seekers sit on one 1 km spot, likely a signup camp or college.
          Read the seeker count with care.
        </p>
      )}
      <KpiStrip>
        <KpiCard label={`Seekers${of}`} value={fmtInt(m.seekers)} />
        <KpiCard
          label={unit + ageSuffix(view.age) + of}
          value={fmtInt(m.demand)}
          footnote={view.age === "all" ? `${fmtInt(fresh)} added in the last 30 days` : undefined}
        />
        <KpiCard
          label={`Per 100 seekers${of}`}
          value={m.seekers ? fmt1(m.rate) : "–"}
          footnote={`district: ${r.seekers ? fmt1(r.rate) : "–"}`}
        />
        <KpiCard
          label="Against the district"
          value={m.isRest || !m.seekers ? "–" : `${fmt1(m.index)}×`}
          footnote="2× or more = more jobs; half or less = more seekers"
        />
      </KpiStrip>
      <div className={sideBySide ? "grid gap-4 lg:grid-cols-3 lg:items-start" : "space-y-4"}>
        <Panel flush className={sideBySide ? "lg:col-span-2" : undefined} title="Where it is">
          <div className="relative h-[360px] sm:h-[420px] lg:h-[480px]">
            <React.Suspense fallback={<div className="absolute inset-0 animate-pulse bg-muted" />}>
              <MarketMap
                result={r}
                view={view}
                selected={m.market_id}
                onSelect={(id) =>
                  id &&
                  id !== m.market_id &&
                  navigate({ to: "/results/market-map/$marketId", params: { marketId: id }, search })
                }
              />
            </React.Suspense>
          </div>
        </Panel>
        {flows && <Applications flows={flows} mv={mv} search={search} wide={!sideBySide} />}
      </div>
      {!m.isRest && (
        <WorkTable data={data} mv={mv} marketId={m.market_id} onPick={(role) => set({ role })} />
      )}
      {data.employers && (
        <Employers
          rows={data.employers.filter((e) => e.market_id === m.market_id)}
          marketId={m.market_id}
          age={view.age}
          allWork={!!mv.role}
        />
      )}
    </div>
  );
}

/** Name of a market outside this district's list; ids look like "GZB-01", or "GZB-REST" for the rest of a district. */
function marketName(id: string): string {
  if (!id.endsWith("-REST")) return CENTRES.find((c) => c.market_id === id)?.market ?? id;
  const near = CENTRES.find((c) => c.market_id.startsWith(id.slice(0, 3)));
  return near ? `Rest of ${near.district}` : id;
}

/** Where this market's seekers applied, and where applicants to its jobs came from. */
function Applications({
  flows,
  mv,
  search,
  wide,
}: {
  flows: { out: MarketFlows; in: MarketFlows };
  mv: MarketView;
  search: MarketSearch;
  wide: boolean;
}) {
  const name = new Map(
    mv.result.markets.map((x) => [
      x.market_id,
      x.isRest ? `Rest of ${mv.view.district}` : x.market,
    ]),
  );
  const side = (title: string, f: MarketFlows, local: string) => (
    <section className="space-y-1.5">
      <h4 className="text-sm font-semibold text-brand-navy">{title}</h4>
      {!f.total ? (
        <p className="text-sm text-muted-foreground">No applications yet.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {fmtInt(f.total)} applications · {fmtInt(f.local)} {local}
            {f.accepted ? ` · ${fmtInt(f.accepted)} accepted` : ""}
          </p>
          <ul className="space-y-1">
            {f.placed.slice(0, 4).map((l: FlowLink) => (
              <li key={l.id} className="flex items-center justify-between gap-3 text-sm">
                <MarketLink id={l.id} search={search}>
                  {name.get(l.id) ?? marketName(l.id)}
                </MarketLink>
                <span className="tabular-nums">{fmtInt(l.n)}</span>
              </li>
            ))}
          </ul>
          {f.unplaced > 0 && (
            <p className="text-xs text-muted-foreground">
              + {fmtInt(f.unplaced)} from outside these markets or with no usable location
            </p>
          )}
        </>
      )}
    </section>
  );
  return (
    <Panel
      title="Applications"
      // Applications are not split by kind of work: say so under a picked one.
      description={[mv.role ? "All kinds of work" : "", mv.view.age === "30d" ? "All time, not only the last 30 days" : ""].filter(Boolean).join(". ") || undefined}
    >
      <div
        className={wide ? "grid gap-4 sm:grid-cols-2" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-1"}
      >
        {side("Where seekers here applied", flows.out, "in this market")}
        {side("Who applied to jobs here", flows.in, "from this market")}
      </div>
    </Panel>
  );
}

function Employers({
  rows,
  marketId,
  age,
  allWork,
}: {
  rows: EmployerRow[];
  marketId: string;
  age: MarketView["view"]["age"];
  allWork: boolean;
}) {
  if (!rows.length) return null;
  const columns: ColumnDef<EmployerRow>[] = [
    {
      accessorKey: "employer",
      header: "Employer",
      meta: { className: "min-w-48", sortFirst: "asc" },
    },
    {
      accessorKey: age === "30d" ? "postings_30d" : "postings",
      header: age === "30d" ? "Postings (30 days)" : "Postings",
      meta: R,
      cell: ({ getValue }) => fmtInt(getValue<number>()),
    },
    {
      accessorKey: "openings",
      header: age === "30d" ? "Openings (all postings)" : "Openings",
      meta: R,
      cell: ({ getValue }) => fmtInt(getValue<number>()),
    },
    {
      accessorKey: "applications",
      header: "Applied",
      meta: R,
      cell: ({ getValue }) => fmtInt(getValue<number>()),
    },
    {
      accessorKey: "accepted",
      header: "Accepted",
      meta: R,
      cell: ({ getValue }) => fmtInt(getValue<number>()),
    },
  ];
  return (
    <Panel
      flush
      title="Biggest employers here"
      description={`${allWork ? "All kinds of work. " : ""}${fmtInt(rows[0].employers_in_market)} ${rows[0].employers_in_market === 1 ? "employer has" : "employers have"} live postings in this market. Applied counts applications to these live posts.`}
    >
      <DataTable
        download={`employers-${marketId}`}
        columns={columns}
        data={rows}
        getRowId={(e) => e.employer}
        caption="Biggest employers in this market"
      />
    </Panel>
  );
}
