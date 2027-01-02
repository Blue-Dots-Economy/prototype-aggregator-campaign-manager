import type { ColumnDef } from "./DataTable";
import { DataTable } from "./DataTable";
import { Panel } from "./ui";
import { fmtInt } from "./format";
import { Button } from "@/components/ui/button";
import type { MarketData } from "./datasets";
import { familyTotals, NO_ROLE } from "./lib/families";
import { ageSuffix, fmt1 } from "./lib/logic";
import { demandWord, rateLabel, type MarketView } from "./view";

type Row = {
  family: string;
  seekers: number;
  demand: number;
  rate: number;
  hardJobs: number | null; // jobs (or their openings) with fewer than 5 seekers of this kind within 10 km
  stranded: number | null; // seekers with no job of this kind within 10 km
};

const R = { align: "right" } as const;

/**
 * Seekers against jobs for each kind of work, in the district or one market. Kinds that say
 * nothing about the work ("Open to anything", ...) sit at the bottom.
 */
export function WorkTable({
  data,
  mv,
  marketId,
  onPick,
  fill,
}: {
  data: MarketData;
  mv: MarketView;
  marketId?: string;
  onPick?: (family: string) => void;
  /** Take the height the parent column leaves and scroll inside it (the one-screen page). */
  fill?: boolean;
}) {
  if (!data.families) return null;
  const { view, base } = mv;
  const pool = (data.pool ?? []).filter(
    (p) => p.district === view.district && (!marketId || p.market_id === marketId),
  );
  const sum = (family: string, k: "hard_jobs" | "hard_openings" | "stranded_seekers") =>
    data.pool ? pool.filter((p) => p.family === family).reduce((s, p) => s + p[k], 0) : null;
  const rows: Row[] = familyTotals(data.families, view, marketId)
    .filter((t) => t.seekers || t.demand)
    .map((t) => ({
      ...t,
      hardJobs: sum(t.family, view.measure === "openings" ? "hard_openings" : "hard_jobs"),
      stranded: sum(t.family, "stranded_seekers"),
    }))
    .sort(
      (a, b) =>
        Number(NO_ROLE.has(a.family)) - Number(NO_ROLE.has(b.family)) ||
        b.seekers + b.demand - (a.seekers + a.demand),
    );
  const word = demandWord(view);
  // The pool counts every live job: it has no 30-day cut.
  const live = view.age === "30d" ? " (all live)" : "";
  const columns: ColumnDef<Row>[] = [
    {
      accessorKey: "family",
      header: "Kind of work",
      meta: { className: "min-w-44", sortFirst: "asc" },
      cell: ({ row: { original: r } }) =>
        onPick && !NO_ROLE.has(r.family) ? (
          <Button
            variant="link"
            className="h-auto min-h-11 whitespace-normal p-0 text-left font-medium md:min-h-0"
            onClick={() => onPick(r.family)}
          >
            {r.family}
          </Button>
        ) : (
          <span className={NO_ROLE.has(r.family) ? "text-muted-foreground" : "font-medium"}>
            {r.family}
          </span>
        ),
    },
    {
      accessorKey: "seekers",
      header: "Seekers",
      meta: R,
      cell: ({ getValue }) => fmtInt(getValue<number>()),
    },
    {
      accessorKey: "demand",
      header: `${view.measure === "openings" ? "Openings" : "Postings"}${ageSuffix(view.age)}`,
      meta: R,
      cell: ({ getValue }) => fmtInt(getValue<number>()),
    },
    {
      id: "rate",
      // No seekers: no rate (blank in the file too), not a rate of 0.
      accessorFn: (r) => (r.seekers ? r.rate : null),
      header: rateLabel(view),
      meta: R,
      cell: ({ row: { original: r } }) => {
        const short = base.rate && r.seekers >= 30 && r.rate >= 2 * base.rate;
        const over = base.rate && r.seekers >= 30 && r.rate <= 0.5 * base.rate;
        return (
          <span
            className={
              short ? "font-semibold text-emerald-700 dark:text-emerald-400" : over ? "font-semibold text-red-700 dark:text-red-400" : undefined
            }
          >
            {r.seekers ? fmt1(r.rate) : "–"}
            {/* Not colour alone: an arrow, and words for screen readers. */}
            {short ? <span aria-hidden> ▲</span> : over ? <span aria-hidden> ▼</span> : null}
            {short ? <span className="sr-only"> (well above district)</span> : over ? <span className="sr-only"> (well below district)</span> : null}
          </span>
        );
      },
    },
    ...(data.pool
      ? ([
          {
            accessorKey: "hardJobs",
            header: `Hard to fill${live}`,
            meta: { ...R, className: "hidden md:table-cell" },
            // Rows with no job role are left out of the matching, so they have no count.
            cell: ({ row: { original: r } }) => (NO_ROLE.has(r.family) ? "–" : fmtInt(r.hardJobs ?? 0)),
          },
          {
            accessorKey: "stranded",
            header: `Seekers with no job near${live}`,
            meta: { ...R, className: "hidden md:table-cell" },
            cell: ({ row: { original: r } }) => (NO_ROLE.has(r.family) ? "–" : fmtInt(r.stranded ?? 0)),
          },
        ] satisfies ColumnDef<Row>[])
      : []),
  ];
  return (
    <Panel
      flush
      className={fill ? "flex min-h-0 flex-1 flex-col" : undefined}
      title={marketId ? "Kinds of work here" : "Kinds of work"}
      description={`▲ green: at least 2× the district's ${word} per seeker. ▼ red: half or less. Hard to fill = under 5 matching seekers within 10 km.`}
    >
      <DataTable
        download={`kinds-of-work-${marketId ?? view.district}`}
        columns={columns}
        data={rows}
        getRowId={(r) => r.family}
        caption="Seekers and jobs by kind of work"
        maxHeight={fill ? undefined : 480}
        fill={fill}
      />
    </Panel>
  );
}
