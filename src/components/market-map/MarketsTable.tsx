import { useState } from "react";
import type { ColumnDef } from "./DataTable";
import { DataTable } from "./DataTable";
import { Panel } from "./ui";
import { StatusBadge } from "./ui";
import { Button } from "@/components/ui/button";
import { fmtInt, plural } from "./format";
import { ageSuffix, fmt1, showPileWarning, type MarketResult } from "./lib/logic";
import { marketTag } from "./markets";
import type { MarketSearch } from "./search";
import { callText, callTone, demandWord, rateLabel, type MarketView } from "./view";
import { MarketLink } from "./MarketLink";

const R = { align: "right" } as const;

/** Every market with its seekers, demand and rate; the rest of the district last. */
export function MarketsTable({ mv, search, fill }: { mv: MarketView; search: MarketSearch; fill?: boolean }) {
  const { result: r, view } = mv;
  const [showEmpty, setShowEmpty] = useState(false);
  const empty = r.markets.filter((m) => !m.isRest && m.seekers === 0 && m.demand === 0).length;
  // Markets with no seekers and no postings only add rows; they stay a click away.
  const rows =
    showEmpty || empty === 0
      ? r.markets
      : r.markets.filter((m) => m.isRest || m.seekers > 0 || m.demand > 0);
  const columns: ColumnDef<MarketResult>[] = [
    {
      id: "market",
      accessorFn: (m) => (m.isRest ? `Rest of ${view.district}` : m.market),
      header: "Market",
      meta: { className: "min-w-40", sortFirst: "asc" },
      cell: ({ row: { original: m } }) =>
        m.isRest ? (
          <span className="text-muted-foreground">Rest of {view.district}</span>
        ) : (
          <div>
            <MarketLink id={m.market_id} search={search}>
              {m.market}
            </MarketLink>
            {/* Seekers and postings columns are hidden on a phone; show them here instead. */}
            <div className="text-xs tabular-nums text-muted-foreground sm:hidden">
              {plural(m.seekers, "seeker")} · {plural(m.demand, demandWord(view, false))}
            </div>
            <div className="max-w-40 truncate text-xs sm:max-w-64 text-muted-foreground" title={m.localities}>
              {m.localities}
            </div>
            {marketTag(m.market_id) && (
              <div className="text-xs text-muted-foreground">{marketTag(m.market_id)}</div>
            )}
          </div>
        ),
    },
    {
      id: "call",
      header: "Against district",
      accessorFn: (m) => (m.isRest ? "" : callText(m.call)),
      cell: ({ row: { original: m } }) =>
        m.isRest ? null : (
          <div className="space-y-1">
            <StatusBadge tone={callTone(m.call)}>
              {callText(m.call)}
            </StatusBadge>
            {showPileWarning(m) && (
              <div className="text-xs text-amber-700 dark:text-amber-400">{fmt1(m.pile!)}% on one spot</div>
            )}
          </div>
        ),
    },
    {
      accessorKey: "seekers",
      header: "Seekers",
      meta: { ...R, className: "hidden sm:table-cell" },
      cell: ({ getValue }) => fmtInt(getValue<number>()),
    },
    {
      accessorKey: "demand",
      header: (view.measure === "openings" ? "Openings" : "Postings") + ageSuffix(view.age),
      meta: { ...R, className: "hidden sm:table-cell" },
      cell: ({ getValue }) => fmtInt(getValue<number>()),
    },
    {
      id: "rate",
      // No seekers: no rate (blank in the file too), not a rate of 0.
      accessorFn: (m) => (m.seekers ? m.rate : null),
      header: rateLabel(view),
      meta: R,
      // No seekers: there is no rate, not a rate of 0.
      cell: ({ row: { original: m } }) => (m.seekers ? fmt1(m.rate) : "–"),
    },
    {
      id: "index",
      accessorFn: (m) => (m.isRest || !m.seekers ? null : m.index),
      header: "× district",
      meta: { ...R, className: "hidden lg:table-cell" },
      cell: ({ row: { original: m } }) => (m.isRest ? "" : m.seekers ? `${fmt1(m.index)}×` : "–"),
    },
  ];
  return (
    <Panel
      flush
      className={fill ? "flex min-h-0 flex-1 flex-col" : undefined}
      title="Markets"
      description={`${rateLabel(view)} in each market against the district's ${r.seekers ? fmt1(r.rate) : "–"}. Under 30 seekers is too few to call.`}
    >
      <DataTable
        download={`markets-${view.district}`}
        columns={fill ? narrow(columns) : columns}
        data={rows}
        getRowId={(m) => m.market_id}
        pinLast={(m) => m.isRest}
        caption={`Markets in ${view.district}`}
        fill={fill}
      />
      {empty > 0 && (
        <div className="border-t px-4 py-2">
          <Button variant="ghost" size="sm" className="h-11 md:h-8" onClick={() => setShowEmpty((v) => !v)}>
            {showEmpty
              ? "Hide markets with no data"
              : `Show ${plural(empty, "market")} with no data`}
          </Button>
        </div>
      )}
    </Panel>
  );
}

/** The one-screen column is narrow: the rate right after the call, and no × district (the call already says it). */
function narrow<T>(columns: ColumnDef<T>[]): ColumnDef<T>[] {
  const id = (c: ColumnDef<T>) => c.id ?? c.accessorKey;
  const pick = (k: string) => columns.find((c) => id(c) === k)!;
  return ["market", "call", "rate", "seekers", "demand"].map(pick);
}
