import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, ArrowLeft, ChevronLeft, ChevronRight, LockKeyhole, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { editItemFn, getPlanFn, rejectPlanFn, tonightFn } from "@/lib/autopilot.functions";
import { cityLabel } from "@/lib/autopilot/model";
import { maskPhone } from "@/lib/mask-phone";
import type { PlanItemDto } from "@/lib/autopilot/types";
import { Panel } from "@/components/Panel";
import { PageHeader } from "@/components/explain/PageHeader";
import { TermLabel } from "@/components/explain/TermLabel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  return <Panel title={`${item.position + 1}. ${item.agentName}`} description={`${item.audience} · ${item.people} people · ${item.concurrency} lines`}>
    <div className="space-y-5">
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

export function PlanPage({ city, day, page, onPage }: { city: "gzb" | "hubli"; day: string; page: number; onPage: (page: number) => void }) {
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
      <PageHeader title={`${cityLabel(city)} · ${day}`} purpose="Check who is on each of this city's draft calling lists for the night, and trim them if needed. Nothing is dialled in this phase." sources={["app", "raya"]}
        toolbar={plan.data ? <p className="text-sm text-muted-foreground">{plan.data.items.length} draft lists, <TermLabel id="ap-people">{plan.data.items.reduce((sum, item) => sum + item.people, 0)} people</TermLabel>, <TermLabel id="ap-lines">{plan.data.lines} lines</TermLabel>. Review every person before Phase B is considered.</p> : null} />
    </div>
    {tonight.isPending || (planId !== undefined && plan.isPending) ? <Panel><p className="text-sm text-muted-foreground">Loading draft lists…</p></Panel> : tonight.isError || plan.isError ? <Panel><div className="flex items-center gap-3 text-sm text-destructive"><AlertCircle className="h-4 w-4" />Could not load this plan.<Button size="sm" variant="outline" onClick={retry}>Retry</Button></div></Panel> : !planId || !plan.data ? <Panel><p className="text-sm text-muted-foreground">No plan exists for this city and day. Build drafts from Autopilot settings.</p><Button asChild className="mt-3" size="sm"><Link to="/settings/autopilot">Open settings</Link></Button></Panel> : <>
      <div className="flex flex-wrap items-center gap-2 rounded-md border p-3">
        <Badge>{plan.data.status}</Badge>
        <Button disabled title="Approval is turned off until Phase B."><LockKeyhole className="h-4 w-4" />Approval not enabled yet</Button>
        {plan.data.status === "draft" ? <Button variant="outline" className="text-destructive" disabled={rejection.isPending} onClick={() => { if (window.confirm(`Reject the ${cityLabel(city)} draft for ${day}?`)) rejection.mutate({ data: { planId: plan.data!.id } }); }}>Reject draft</Button> : null}
      </div>
      {plan.data.warnings.length ? <Panel title="Build warnings"><ul className="space-y-1 text-sm text-muted-foreground">{plan.data.warnings.map((warning) => <li key={warning}>• {warning}</li>)}</ul></Panel> : null}
      {plan.data.items.map((item) => <ItemCard key={`${item.id}-${item.people}-${item.concurrency}`} item={item} city={city} day={day} page={page} editable={plan.data!.status === "draft"} onPage={onPage} />)}
      <div className="flex justify-between"><Button variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="h-4 w-4" />Previous page</Button><Button variant="outline" disabled={!plan.data.items.some((item) => item.hasMore)} onClick={() => onPage(page + 1)}>Next page<ChevronRight className="h-4 w-4" /></Button></div>
    </>}
  </div>;
}
