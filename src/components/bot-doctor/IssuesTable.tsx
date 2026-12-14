import { TermLabel } from "@/components/explain/TermLabel";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtPct } from "@/lib/bot-doctor/format";
import { rowKey, type Row } from "@/lib/bot-doctor/report";
import { cn } from "@/lib/utils";

const priorityClass = (priority: string) => priority === "High"
  ? "border-destructive/20 bg-destructive/10 text-destructive"
  : priority === "Mid" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-border bg-muted text-muted-foreground";

export function IssuesTable({ rows, mode = "period", selected, onSelect }: {
  rows: Row[]; mode?: "period" | "campaign"; selected?: string | null; onSelect: (key: string) => void;
}) {
  if (!rows.length) return <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">No issues match this view.</div>;
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <Table>
        <TableHeader><TableRow>
          <TableHead>Priority</TableHead><TableHead>ID</TableHead><TableHead>Issue</TableHead><TableHead>Bot</TableHead>
          <TableHead><TermLabel id="bd-issue-calls">Calls</TermLabel></TableHead><TableHead><TermLabel id="bd-change">Change</TermLabel></TableHead>
          {mode === "campaign" && <TableHead>Verdict</TableHead>}<TableHead>Status</TableHead>
        </TableRow></TableHeader>
        <TableBody>{rows.map((issue) => {
          const key = rowKey(issue);
          return <TableRow key={key} className={cn("cursor-pointer", selected === key && "bg-accent/60")}
            onClick={() => onSelect(key)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSelect(key); }} tabIndex={0}>
            <TableCell><Badge variant="outline" className={priorityClass(issue.priority)}>{issue.priority}</Badge></TableCell>
            <TableCell className="font-mono text-xs">{issue.id}</TableCell>
            <TableCell className="min-w-72 max-w-xl"><button type="button" className="text-left text-sm font-medium hover:underline" onClick={() => onSelect(key)}>{issue.title}</button>
              <div className="mt-0.5 text-xs text-muted-foreground">{issue.kind} · {issue.category}</div></TableCell>
            <TableCell className="text-sm">{issue.agent}</TableCell>
            <TableCell className="whitespace-nowrap text-sm">{issue.calls} of {issue.of}<div className="text-xs text-muted-foreground">{fmtPct(issue.rate, 1)}</div></TableCell>
            <TableCell className="text-sm">{issue.change}</TableCell>
            {mode === "campaign" && <TableCell><Badge variant="outline">{issue.verdict}</Badge><div className="mt-1 text-xs text-muted-foreground">Previous {issue.prevCalls ?? 0} of {issue.prevOf ?? 0}</div></TableCell>}
            <TableCell><Badge variant="secondary">{issue.status}</Badge></TableCell>
          </TableRow>;
        })}</TableBody>
      </Table>
    </div>
  );
}
