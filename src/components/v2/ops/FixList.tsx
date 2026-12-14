import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtInt, fmtPct } from "@/lib/bot-doctor/format";
import { rowKey, type Row } from "@/lib/bot-doctor/report";
import { beforeAfter, groupByBot } from "@/lib/v2/ops-fixlist";
import { cn } from "@/lib/utils";

const priorityClass = (priority: string) => priority === "High"
  ? "border-destructive/20 bg-destructive/10 text-destructive"
  : priority === "Mid" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-border bg-muted text-muted-foreground";

function rate(calls: number, of: number): string {
  if (!of) return "-";
  return of < 30 ? `thin (n=${of})` : fmtPct(calls / of, 1);
}

function BeforeAfter({ row }: { row: Row }) {
  const ba = beforeAfter(row);
  if (!ba) return <span className="text-muted-foreground">-</span>;
  const side = (label: string, c: { calls: number; of: number } | null) =>
    <div>{label}: {c ? `${fmtInt(c.calls)} of ${fmtInt(c.of)} (${rate(c.calls, c.of)})` : "no campaign yet"}</div>;
  return <div className="space-y-0.5 text-xs">
    {side("Before", ba.before)}{side("After", ba.after)}
    {row.afterFix ? <Badge variant="outline" className="mt-1">{row.afterFix}</Badge> : null}
  </div>;
}

/** Bot Doctor fix list: every issue grouped under its bot, worst bot first. */
export function FixList({ rows, selected, onSelect }: { rows: Row[]; selected?: string | null; onSelect: (key: string) => void }) {
  if (!rows.length) return <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">No issues match this view.</div>;
  return <div className="space-y-5">
    {groupByBot(rows).map((group) => <section key={group.bot} aria-labelledby={`bot-${group.bot}`} className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b bg-muted/40 px-4 py-3">
        <h3 id={`bot-${group.bot}`} className="font-semibold">{group.bot}</h3>
        <p className="text-xs text-muted-foreground">{group.open} open{group.openHigh ? `, ${group.openHigh} High` : ""} · {group.rows.length} in view</p>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Issue</TableHead><TableHead>Examples</TableHead><TableHead>Count</TableHead>
            <TableHead>Status</TableHead><TableHead>Fix shipped</TableHead><TableHead>Before and after</TableHead>
          </TableRow></TableHeader>
          <TableBody>{group.rows.map((issue) => {
            const key = rowKey(issue);
            return <TableRow key={key} className={cn("cursor-pointer align-top", selected === key && "bg-accent/60")} onClick={() => onSelect(key)}>
              <TableCell className="min-w-64 max-w-md">
                <div className="flex items-start gap-2">
                  <Badge variant="outline" className={cn("shrink-0", priorityClass(issue.priority))}>{issue.priority}</Badge>
                  <button type="button" className="text-left text-sm font-medium hover:underline" onClick={(e) => { e.stopPropagation(); onSelect(key); }}>{issue.title}</button>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{issue.id} · {issue.kind} · {issue.category}</div>
              </TableCell>
              <TableCell className="text-xs">
                {issue.examples.length ? <>
                  <div>{fmtInt(issue.examples.length)} calls</div>
                  <div className="font-mono text-[11px] text-muted-foreground">{issue.examples.slice(0, 2).map((x) => x.callId.slice(0, 8)).join(", ")}</div>
                </> : <span className="text-muted-foreground">None</span>}
              </TableCell>
              <TableCell className="whitespace-nowrap text-sm">{fmtInt(issue.calls)} of {fmtInt(issue.of)}<div className="text-xs text-muted-foreground">{rate(issue.calls, issue.of)}</div></TableCell>
              <TableCell><Badge variant="secondary">{issue.status}</Badge></TableCell>
              <TableCell className="whitespace-nowrap text-sm">{issue.fixedOn ?? <span className="text-muted-foreground">Not yet</span>}</TableCell>
              <TableCell><BeforeAfter row={issue} /></TableCell>
            </TableRow>;
          })}</TableBody>
        </Table>
      </div>
    </section>)}
  </div>;
}
