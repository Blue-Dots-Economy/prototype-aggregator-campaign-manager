import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { approvePlanFn, editItemFn, getPlanFn, previewApprovalFn, rejectPlanFn, tonightFn } from "@/lib/autopilot.functions";
import { approvalConfirmation } from "@/lib/autopilot/approval";
import { cityLabel, isScheduledCity } from "@/lib/autopilot/model";
import { maskPhone } from "@/lib/mask-phone";
import type { PlanDetailDto, PlanItemDto } from "@/lib/autopilot/types";
import { useAuth } from "@/auth/context";
import { isBlueDotsV2Pilot } from "@/auth/permissions";
import { Panel } from "@/components/Panel";
import { PageHeader } from "@/components/explain/PageHeader";
import { TermLabel } from "@/components/explain/TermLabel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function Counts({ value, skipShare = false }: { value: Record<string, number>; skipShare?: boolean }) {
  const entries = Object.entries(value).filter(([key, n]) => n > 0 && (!skipShare || key !== "share"));
  if (!entries.length) return <span className="text-xs text-muted-foreground">None</span>;
  return <div className="flex flex-wrap gap-1.5">{entries.map(([key, n]) => <Badge key={key} variant="secondary">{key}: {n}</Badge>)}</div>;
}

function ItemCard({ item, city, day, page, editable, onPage }: { item: PlanItemDto; city: "gzb" | "hubli"; day: string; page: number; editable: boolean; onPage: (page: number) => void }) {
  const [people, setPeople] = useState(item.people);
  const [lines, setLines] = useState(item.concurrency);
  const client = useQueryClient();
  const edit = useServerFn(editItemFn);
  const mutation = useMutation({
    mutationFn: edit,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["autopilot"] });
      toast.success("Draft list updated");
    },
    onError: (error) => toast.error(error.message),
  });
  const save = () => mutation.mutate({ data: { itemId: item.id, people, lines } });
  const remove = () => {
    if (window.confirm(`Remove the ${item.agentName} list from this draft?`)) mutation.mutate({ data: { itemId: item.id, remove: true } });
  };
  return <Panel title={`${item.position + 1}. ${item.agentName}`} description={`${item.audience} · ${item.people} people · ${item.concurrency} lines${item.launchStatus ? ` · ${item.launchStatus}` : ""}${item.batchId ? ` · batch ${item.batchId}` : ""}`}>
    <div className="space-y-5">
      {item.launchError && item.launchStatus === "failed" ? <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{item.launchError}</p> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <div><h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Why these people</h3><Counts value={item.why} /></div>
        <div><h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Left out</h3><Counts value={item.leftOut} skipShare /></div>
      </div>
      {editable ? <div className="flex flex-wrap items-end gap-3 rounded-md border bg-muted/30 p-3">
        <div><Label htmlFor={`people-${item.id}`} className="text-xs">People (lower only)</Label><Input id={`people-${item.id}`} type="number" min={0} max={item.people} value={people} onChange={(event) => setPeople(Math.max(0, Math.min(item.people, Number(event.target.value))))} className="mt-1 w-28" /></div>
        <div><Label htmlFor={`lines-${item.id}`} className="text-xs">Lines (lower only)</Label><Input id={`lines-${item.id}`} type="number" min={0} max={item.concurrency} value={lines} onChange={(event) => setLines(Math.max(0, Math.min(item.concurrency, Number(event.target.value))))} className="mt-1 w-24" /></div>
        <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={save}>Save draft edits</Button>
        <Button size="sm" variant="ghost" className="text-destructive" disabled={mutation.isPending} onClick={remove}><Trash2 className="h-4 w-4" />Remove list</Button>
      </div> : null}
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2 font-medium">Name</th><th className="px-3 py-2 font-medium">Phone number</th><th className="px-3 py-2 font-medium">Status</th>{editable ? <th className="px-3 py-2 font-medium">Draft action</th> : null}</tr></thead>
          <tbody>{item.contacts.length ? item.contacts.map((contact) => <tr key={`${contact.contact_phone}-${contact.status}`} className="border-t">
            <td className="px-3 py-2">{contact.contact_name || "-"}</td><td className="px-3 py-2 font-mono text-xs">{maskPhone(contact.contact_phone)}</td><td className="px-3 py-2"><Badge variant="outline">{contact.status.replaceAll("_", " ")}</Badge></td>
            {editable ? <td className="px-3 py-2"><Button size="sm" variant="ghost" className="h-7 text-xs text-destructive" disabled={mutation.isPending} onClick={() => { if (window.confirm(`Drop ${contact.contact_name || maskPhone(contact.contact_phone)} from the ${item.agentName} list?`)) mutation.mutate({ data: { itemId: item.id, dropPhone: contact.contact_phone } }); }}>Drop number</Button></td> : null}
          </tr>) : <tr><td colSpan={editable ? 4 : 3} className="px-3 py-8 text-center text-muted-foreground">No people on this list.</td></tr>}</tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground"><span>Page {page} · 50 people per list</span><div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="h-4 w-4" />Previous</Button>
        <Button size="sm" variant="outline" disabled={!item.hasMore} onClick={() => onPage(page + 1)}>Next<ChevronRight className="h-4 w-4" /></Button>
      </div></div>
    </div>
  </Panel>;
}

function ApprovalControls({ plan, canApprove }: { plan: PlanDetailDto; canApprove: boolean }) {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const previewFn = useServerFn(previewApprovalFn);
  const approveFn = useServerFn(approvePlanFn);
  const client = useQueryClient();
  const expected = approvalConfirmation(plan.city, plan.day);
  const preview = useQuery({
    queryKey: ["autopilot", "approval-preview", plan.id, plan.builtAt],
    queryFn: () => previewFn({ data: { planId: plan.id, builtAt: plan.builtAt! } }),
    enabled: open && plan.builtAt !== null,
    retry: false,
  });
  const approval = useMutation({
    mutationFn: approveFn,
    onSuccess: async () => {
      setOpen(false);
      setConfirmation("");
      await client.invalidateQueries({ queryKey: ["autopilot"] });
      toast.success("Plan approved; list results are shown below.");
    },
    onError: (error) => toast.error(error.message),
  });
  if (!canApprove) return <span className="text-xs text-muted-foreground">Read-only plan</span>;
  const ready = plan.status === "draft" && plan.builtAt !== null && plan.completedAt !== null;
  const result = approval.data;
  return <>
    {ready ? <Button onClick={() => setOpen(true)}><CheckCircle2 className="h-4 w-4" />Approve and schedule</Button> : null}
    <Dialog open={open} onOpenChange={(next) => { if (!approval.isPending) setOpen(next); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle><TermLabel id="ap-approve">Approve and schedule</TermLabel></DialogTitle>
          <DialogDescription>Approve {cityLabel(plan.city)} for {plan.day}. Every person is checked again before any list is sent to Raya.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-3 rounded-md border bg-muted/30 p-3 text-center text-sm">
          <div><strong>{plan.items.length}</strong><div className="text-xs text-muted-foreground">Lists</div></div>
          <div><strong>{plan.items.reduce((sum, item) => sum + item.people, 0)}</strong><div className="text-xs text-muted-foreground">People</div></div>
          <div><strong>{plan.lines}</strong><div className="text-xs text-muted-foreground">Lines</div></div>
        </div>
        {preview.isPending ? <p className="text-sm text-muted-foreground">Running the no-write safety re-check…</p> : preview.isError ? (
          <div className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{preview.error.message}</div>
        ) : preview.data ? <div className="space-y-3">
          <p className="text-sm"><strong>{preview.data.removed}</strong> people will be removed by the <TermLabel id="ap-recheck">Re-check</TermLabel>, <strong>{preview.data.trimmed}</strong> <TermLabel id="ap-cut-for-time">cut for time</TermLabel>.</p>
          <p className="rounded-md border border-brand/20 bg-brand-soft p-3 text-sm text-brand">{preview.data.startNow ? `Calls start now, using ${preview.data.startTime} IST as the schedule start.` : "Calls are scheduled to start at 17:00 IST."}</p>
          <div className="max-h-56 overflow-y-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2 font-medium">List</th><th className="px-3 py-2 font-medium">People</th><th className="px-3 py-2 font-medium">Lines</th><th className="px-3 py-2 font-medium">Outcome</th></tr></thead>
              <tbody>{preview.data.lists.map((item) => <tr key={item.itemId} className="border-t">
                <td className="px-3 py-2">{item.agentName}</td><td className="px-3 py-2">{item.people}</td><td className="px-3 py-2">{item.lines}</td>
                <td className="px-3 py-2 text-xs">{item.status === "ready" ? `${item.removed} removed · ${item.trimmed} cut` : item.reason}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </div> : null}
        <div>
          <Label htmlFor="approval-confirmation">Type <strong>{expected}</strong> to approve</Label>
          <Input id="approval-confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder={expected} autoComplete="off" className="mt-2" />
        </div>
        {approval.isError ? <p className="text-sm text-destructive">{approval.error.message}</p> : null}
        <DialogFooter>
          <Button variant="outline" disabled={approval.isPending} onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={confirmation.trim() !== expected || !preview.data || approval.isPending} onClick={() => approval.mutate({ data: { planId: plan.id, builtAt: plan.builtAt!, confirmation } })}>
            {approval.isPending ? "Approving and launching…" : "Approve and schedule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {result ? <div className="w-full rounded-md border bg-muted/20 p-4 text-sm">
      <div className="font-medium">Approval result</div>
      <p className="mt-1 text-muted-foreground">{result.scheduled} scheduled for 17:00 IST · {result.startedNow} started now · {result.skipped} skipped · {result.removed} removed by the re-check · {result.trimmed} cut for time</p>
      {result.failed.length ? <ul className="mt-3 space-y-2 text-destructive">{result.failed.map((failure) => <li key={failure.itemId}><strong>{failure.list}:</strong> {failure.reason}</li>)}</ul> : <p className="mt-2 text-emerald-700 dark:text-emerald-400">No list failures.</p>}
    </div> : null}
  </>;
}

export function PlanPage({ city, day, page, onPage }: { city: "gzb" | "hubli"; day: string; page: number; onPage: (page: number) => void }) {
  const { session } = useAuth();
  const canApprove = (session?.role === "admin" || session?.role === "jfc")
    && isBlueDotsV2Pilot(session?.email) && isScheduledCity(city);
  const fetchTonight = useServerFn(tonightFn);
  const fetchPlan = useServerFn(getPlanFn);
  const reject = useServerFn(rejectPlanFn);
  const client = useQueryClient();
  const tonight = useQuery({ queryKey: ["autopilot", "tonight", day], queryFn: () => fetchTonight({ data: { day } }) });
  const planId = tonight.data?.plans.find((plan) => plan.city === city)?.id;
  const plan = useQuery({ queryKey: ["autopilot", "plan", planId, page], enabled: planId !== undefined, queryFn: () => fetchPlan({ data: { planId: planId!, page } }) });
  const rejection = useMutation({ mutationFn: reject, onSuccess: async () => { await client.invalidateQueries({ queryKey: ["autopilot"] }); toast.success("Draft plan rejected"); }, onError: (error) => toast.error(error.message) });
  const retry = () => { tonight.refetch(); plan.refetch(); };
  return <div className="space-y-5">
    <div>
      <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2"><Link to="/tonight" search={{ day }}><ArrowLeft className="h-4 w-4" />Both cities</Link></Button>
      <PageHeader title={`${cityLabel(city)} · ${day}`} purpose={isScheduledCity(city) ? "Check who is on each calling list, trim the draft, then approve it before the 20:00 IST deadline." : "Read this historical calling plan. Hubli-Dharwad campaigns now run outside this dashboard."} sources={["app", "raya"]}
        toolbar={plan.data ? <p className="text-sm text-muted-foreground">{plan.data.items.length} lists, <TermLabel id="ap-people">{plan.data.items.reduce((sum, item) => sum + item.people, 0)} people</TermLabel>, <TermLabel id="ap-lines">{plan.data.lines} lines</TermLabel>. Review every person before approving.</p> : null} />
    </div>
    {tonight.isPending || (planId !== undefined && plan.isPending) ? <Panel><p className="text-sm text-muted-foreground">Loading draft lists…</p></Panel> : tonight.isError || plan.isError ? <Panel><div className="flex items-center gap-3 text-sm text-destructive"><AlertCircle className="h-4 w-4" />Could not load this plan.<Button size="sm" variant="outline" onClick={retry}>Retry</Button></div></Panel> : !planId || !plan.data ? <Panel><p className="text-sm text-muted-foreground">No plan exists for this city and day. Build drafts from Autopilot settings.</p><Button asChild className="mt-3" size="sm"><Link to="/settings/autopilot">Open settings</Link></Button></Panel> : <>
      <div className="flex flex-wrap items-center gap-2 rounded-md border p-3">
        <Badge>{plan.data.status}</Badge>
        <ApprovalControls plan={plan.data} canApprove={canApprove} />
        {canApprove && plan.data.status === "draft" ? <Button variant="outline" className="text-destructive" disabled={rejection.isPending} onClick={() => { if (window.confirm(`Reject the ${cityLabel(city)} draft for ${day}?`)) rejection.mutate({ data: { planId: plan.data!.id } }); }}>Reject draft</Button> : null}
        {plan.data.removedOnApprove !== null ? <span className="text-xs text-muted-foreground">{plan.data.removedOnApprove} removed by the approval re-check</span> : null}
      </div>
      {plan.data.warnings.length ? <Panel title="Build warnings"><ul className="space-y-1 text-sm text-muted-foreground">{plan.data.warnings.map((warning) => <li key={warning}>• {warning}</li>)}</ul></Panel> : null}
      {plan.data.items.map((item) => <ItemCard key={`${item.id}-${item.people}-${item.concurrency}-${item.launchStatus}`} item={item} city={city} day={day} page={page} editable={canApprove && plan.data!.status === "draft"} onPage={onPage} />)}
      <div className="flex justify-between"><Button variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="h-4 w-4" />Previous page</Button><Button variant="outline" disabled={!plan.data.items.some((item) => item.hasMore)} onClick={() => onPage(page + 1)}>Next page<ChevronRight className="h-4 w-4" /></Button></div>
    </>}
  </div>;
}
