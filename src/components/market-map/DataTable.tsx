// Small sortable table with a CSV download. Columns use the few TanStack ColumnDef fields the map's tables need.
import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveFile, toCsv } from "@/lib/district-dashboard.export";
import { cn } from "@/lib/utils";

// The file shows what the screen shows: one decimal at most, never 3.3333333.
const csvValue = (v: string | number | null) => (v == null ? "" : typeof v === "number" ? Math.round(v * 10) / 10 : v);

type Meta = { align?: "right"; className?: string; sortFirst?: "asc" | "desc" };
export type ColumnDef<T> = {
  id?: string;
  accessorKey?: keyof T & string;
  accessorFn?: (row: T) => string | number | null;
  header: string;
  meta?: Meta;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cell?: (c: { row: { original: T }; getValue: <V = any>() => V }) => ReactNode;
};

export function DataTable<T>({ columns, data, getRowId, caption, maxHeight, download, pinLast, fill }: {
  columns: ColumnDef<T>[];
  data: T[];
  getRowId: (row: T) => string;
  caption: string;
  maxHeight?: number;
  /** File name without .csv. */
  download: string;
  /** Rows that stay at the bottom whatever the sort (the rest of the district). */
  pinLast?: (row: T) => boolean;
  /** Take the height the parent column leaves and scroll inside it (the one-screen page). */
  fill?: boolean;
}) {
  const [sort, setSort] = useState<{ id: string; desc: boolean } | null>(null);
  const idOf = (c: ColumnDef<T>) => c.id ?? c.accessorKey ?? c.header;
  const valueOf = (c: ColumnDef<T>, row: T) => (c.accessorFn ? c.accessorFn(row) : (row[c.accessorKey!] as string | number | null));
  const by = sort && columns.find((c) => idOf(c) === sort.id);
  const sorted = by
    ? [...data].sort((a, b) => {
        const x = valueOf(by, a), y = valueOf(by, b);
        if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1; // missing values last either way
        const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en-IN");
        return sort!.desc ? -r : r;
      })
    : data;
  const rows = pinLast ? [...sorted.filter((r) => !pinLast(r)), ...sorted.filter(pinLast)] : sorted;
  // First click: big numbers or A to Z first; second: reversed; third: back to the given order.
  const click = (c: ColumnDef<T>) => {
    const id = idOf(c);
    const first = c.meta?.sortFirst ? c.meta.sortFirst === "desc" : c.meta?.align === "right";
    setSort((s) => (s?.id !== id ? { id, desc: first } : s.desc === first ? { id, desc: !first } : null));
  };
  const save = () =>
    saveFile(toCsv({ name: download, columns: columns.map((c) => c.header), rows: rows.map((r) => columns.map((c) => csvValue(valueOf(c, r)))) }), `${download}.csv`, "text/csv");
  const cell = (c: ColumnDef<T>) => cn("px-3 py-1.5 first:pl-4 last:pr-4", c.meta?.align === "right" ? "text-right" : "text-left", c.meta?.className);
  return (
    <div className={cn(fill && "flex min-h-0 flex-1 flex-col")}>
      <div className={cn("relative w-full overflow-auto", fill && "min-h-40 flex-1")} style={{ maxHeight }}>
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-10 bg-muted">
            <tr className="border-b">
              {columns.map((c) => {
                const on = sort?.id === idOf(c);
                const Icon = !on ? ChevronsUpDown : sort!.desc ? ArrowDown : ArrowUp;
                return (
                  <th key={idOf(c)} scope="col" aria-sort={!on ? "none" : sort!.desc ? "descending" : "ascending"} className={cn("sm:whitespace-nowrap text-xs font-medium text-muted-foreground", cell(c))}>
                    <button type="button" onClick={() => click(c)} className={cn("inline-flex min-h-11 items-center gap-1 rounded-sm hover:text-foreground md:min-h-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring", on && "text-foreground")}>
                      {c.header}
                      <Icon className={cn("size-3.5", !on && "opacity-40")} aria-hidden />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={getRowId(r)} className="border-b last:border-0 hover:bg-muted/50">
                {columns.map((c) => (
                  <td key={idOf(c)} className={cn("align-middle", c.meta?.align === "right" && "whitespace-nowrap tabular-nums", cell(c))}>
                    {c.cell ? c.cell({ row: { original: r }, getValue: <V,>() => valueOf(c, r) as V }) : valueOf(c, r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length ? (
        <div className="flex justify-end border-t px-4 py-2">
          <Button variant="ghost" size="sm" className="h-11 md:h-8" onClick={save}><Download className="size-4" aria-hidden /> Download CSV</Button>
        </div>
      ) : <p className="px-4 py-6 text-center text-sm text-muted-foreground">No results</p>}
    </div>
  );
}
