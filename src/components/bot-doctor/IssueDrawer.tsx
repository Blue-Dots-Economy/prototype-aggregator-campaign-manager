import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { setIssueStatusFn } from "@/lib/bot-doctor.functions";
import { whenText, type Row } from "@/lib/bot-doctor/report";
import { SET_STATUSES, type SetStatus } from "@/lib/bot-doctor/trends";

const statusLabels: Record<SetStatus, string> = { new: "New", raised: "Raised", fix_shipped: "Fix shipped", expected: "Expected" };

export function IssueDrawer({ issue, admin, onClose, onSaved }: {
  issue: Row | null; admin: boolean; onClose: () => void; onSaved: () => void;
}) {
  const save = useServerFn(setIssueStatusFn);
  const [status, setStatus] = useState<SetStatus>("new");
  const [fixedOn, setFixedOn] = useState("");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    const stored = issue?.status;
    setStatus(stored === "Raised" ? "raised" : stored === "Expected" ? "expected" : stored === "Fix shipped" || stored === "Clear" || stored === "Fail" || stored === "Closed" ? "fix_shipped" : "new");
    setFixedOn(issue?.fixedOn ?? ""); setRef(issue?.ref ?? ""); setNote(issue?.note ?? "");
  }, [issue?.signature, issue?.agent, issue?.status, issue?.fixedOn, issue?.ref, issue?.note]);
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: () => { toast.success("Issue status saved"); onSaved(); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save status"),
  });
  return <Sheet open={!!issue} onOpenChange={(open) => { if (!open) onClose(); }}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
      {issue && <div className="space-y-6">
        <SheetHeader><div className="flex flex-wrap items-center gap-2 pr-6"><Badge>{issue.priority}</Badge><Badge variant="outline">{issue.id}</Badge><Badge variant="secondary">{issue.status}</Badge></div>
          <SheetTitle>{issue.title}</SheetTitle><SheetDescription>{issue.agent} · {issue.category}</SheetDescription></SheetHeader>
        <section className="space-y-3 text-sm"><div><h4 className="font-semibold">What happens</h4><p className="mt-1 text-muted-foreground">{issue.what}</p></div>
          <div><h4 className="font-semibold">Why it matters</h4><p className="mt-1 text-muted-foreground">{issue.why}</p></div>
          <div><h4 className="font-semibold">Recommended fix</h4><p className="mt-1 text-muted-foreground">{issue.fix}</p></div></section>
        <section><h4 className="text-sm font-semibold">When and why it failed</h4><p className="mt-1 text-sm text-muted-foreground">{whenText(issue) || "No campaign history yet"}</p>
          {!!issue.history.length && <Table className="mt-3"><TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Campaign</TableHead><TableHead>n/N</TableHead><TableHead>Verdict</TableHead></TableRow></TableHeader>
            <TableBody>{issue.history.map((h) => <TableRow key={h.batchId}><TableCell>{h.day}</TableCell><TableCell>{h.name ?? h.batchId}</TableCell><TableCell>{h.calls}/{h.of}</TableCell><TableCell>{h.verdict}</TableCell></TableRow>)}</TableBody></Table>}</section>
        <section><h4 className="text-sm font-semibold">Example calls</h4>{issue.examples.length ? <ul className="mt-2 space-y-1 text-sm text-muted-foreground">{issue.examples.map((e) => <li key={e.callId} className="font-mono text-xs">{e.callId}{e.at ? ` · ${e.at}` : ""}</li>)}</ul> : <p className="mt-1 text-sm text-muted-foreground">No example calls.</p>}</section>
        {admin && <form className="space-y-4 rounded-xl border p-4" onSubmit={(e) => { e.preventDefault(); mutation.mutate({ data: { signature: issue.signature, agent: issue.agent, status, fixedOn: status === "fix_shipped" ? fixedOn : null, ref, note } }); }}>
          <h4 className="text-sm font-semibold">Fix cycle</h4>
          <div><Label htmlFor="issue-status">Status</Label><Select value={status} onValueChange={(v) => setStatus(v as SetStatus)}><SelectTrigger id="issue-status"><SelectValue /></SelectTrigger><SelectContent>{SET_STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabels[s]}</SelectItem>)}</SelectContent></Select></div>
          {status === "fix_shipped" && <div><Label htmlFor="fix-day">Fix day</Label><Input id="fix-day" type="date" required max={new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())} value={fixedOn} onChange={(e) => setFixedOn(e.target.value)} /></div>}
          <div><Label htmlFor="issue-ref">Tracker reference</Label><Input id="issue-ref" maxLength={20} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. I02" /></div>
          <div><Label htmlFor="issue-note">Note</Label><Textarea id="issue-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Saving…" : "Save status"}</Button>
        </form>}
      </div>}
    </SheetContent>
  </Sheet>;
}
