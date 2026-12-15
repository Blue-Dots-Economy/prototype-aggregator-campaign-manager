import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, ArrowLeft, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { addDoNotCallFn, buildNowFn, contactLookupFn, getAutopilotSettingsFn, listDoNotCallFn, removeDoNotCallFn, setAutopilotSettingsFn } from "@/lib/autopilot.functions";
import { cityLabel, type AutopilotCampaignRule } from "@/lib/autopilot/model";
import { Panel } from "@/components/Panel";
import { PageHeader } from "@/components/explain/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

const WEEKDAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [7, "Sun"]] as const;

export function AutopilotSettingsPage() {
  const client = useQueryClient();
  const fetchSettings = useServerFn(getAutopilotSettingsFn);
  const saveSettings = useServerFn(setAutopilotSettingsFn);
  const build = useServerFn(buildNowFn);
  const fetchDnc = useServerFn(listDoNotCallFn);
  const addDnc = useServerFn(addDoNotCallFn);
  const removeDnc = useServerFn(removeDoNotCallFn);
  const lookup = useServerFn(contactLookupFn);
  const settings = useQuery({ queryKey: ["autopilot", "settings"], queryFn: () => fetchSettings() });
  const dnc = useQuery({ queryKey: ["autopilot", "dnc"], queryFn: () => fetchDnc() });
  const [rules, setRules] = useState<AutopilotCampaignRule[]>([]);
  const [phone, setPhone] = useState("");
  const [lookupPhone, setLookupPhone] = useState("");
  useEffect(() => { if (settings.data) setRules(settings.data.campaigns); }, [settings.data]);
  const invalidate = async () => { await client.invalidateQueries({ queryKey: ["autopilot"] }); };
  const save = useMutation({ mutationFn: saveSettings, onSuccess: async () => { await invalidate(); toast.success("Autopilot source rules saved"); }, onError: (error) => toast.error(error.message) });
  const buildMutation = useMutation({ mutationFn: async () => build(), onSuccess: async (result) => { await invalidate(); toast.success(`Draft build ${result.status}: ${result.plans.reduce((sum, plan) => sum + plan.people, 0)} people`); }, onError: (error) => toast.error(error.message) });
  const addMutation = useMutation({ mutationFn: addDnc, onSuccess: async () => { setPhone(""); await invalidate(); toast.success("Added to do-not-call"); }, onError: (error) => toast.error(error.message) });
  const removeMutation = useMutation({ mutationFn: removeDnc, onSuccess: invalidate, onError: (error) => toast.error(error.message) });
  const lookupMutation = useMutation({ mutationFn: lookup, onError: (error) => toast.error(error.message) });
  const runBuild = () => {
    if (window.confirm("Build now / rebuild the Ghaziabad draft? Existing draft edits will be lost. Approved, rejected and expired plans are not touched.")) buildMutation.mutate();
  };
  const update = (index: number, patch: Partial<AutopilotCampaignRule>) => setRules((current) => current.map((rule, i) => i === index ? { ...rule, ...patch } : rule));
  const addRule = () => {
    const agent = settings.data?.agents[0];
    if (!agent) return;
    setRules((current) => [...current, { city: "gzb", agentId: agent.agentId, agentName: agent.name, program: agent.program === "dkb" ? "dkb" : "kkb", audience: agent.program === "dkb" ? "employers" : "seekers", region: "gzb", weekdays: agent.program === "dkb" ? [1] : [1, 2, 3, 4, 5, 6] }]);
  };
  return <div className="space-y-6">
    <div>
      <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2"><Link to="/tonight" search={{}}><ArrowLeft className="h-4 w-4" />Tonight</Link></Button>
      <PageHeader title="Autopilot settings" purpose="Choose which bots build Ghaziabad's draft calling lists, and manage calling rules and do-not-call numbers." sources={["app"]} />
    </div>
    {settings.isPending ? <Panel><p className="text-sm text-muted-foreground">Loading source rules…</p></Panel> : settings.isError ? <Panel><div className="flex items-center gap-3 text-sm text-destructive"><AlertCircle className="h-4 w-4" />Could not load settings.<Button size="sm" variant="outline" onClick={() => settings.refetch()}><RefreshCw className="h-4 w-4" />Retry</Button></div></Panel> : <>
      <Panel title="Campaign sources" description="Bots come from the registered program agents; no agent ID is hard-coded.">
        <div className="space-y-4">
          {rules.some((rule) => rule.city === "hubli") ? <p className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">Hubli-Dharwad campaigns are run outside this dashboard. Saved Hubli source rules remain here but are ignored by builds.</p> : null}
          {rules.length ? rules.map((rule, index) => <div key={`${rule.agentId}-${index}`} className="rounded-md border p-4 space-y-3">
            <div className="grid gap-3 md:grid-cols-4">
              <div><Label className="text-xs">City</Label>{rule.city === "hubli" ? <div className="mt-1 flex h-9 items-center rounded-md border bg-muted/30 px-2 text-sm text-muted-foreground">Hubli-Dharwad</div> : <select aria-label={`City for rule ${index + 1}`} className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm" value="gzb" onChange={() => update(index, { city: "gzb" })}><option value="gzb">Ghaziabad</option></select>}</div>
              <div className="md:col-span-2"><Label className="text-xs">Registered bot</Label><select aria-label={`Bot for rule ${index + 1}`} className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm" value={rule.agentId} onChange={(event) => { const agent = settings.data.agents.find((item) => item.agentId === event.target.value); if (agent) update(index, { agentId: agent.agentId, agentName: agent.name, program: agent.program === "dkb" ? "dkb" : "kkb", audience: agent.program === "dkb" ? "employers" : "seekers" }); }}>{settings.data.agents.map((agent) => <option key={agent.agentId} value={agent.agentId}>{agent.name} · {agent.program.toUpperCase()}</option>)}</select></div>
              <div><Label className="text-xs">Source region</Label><Input aria-label={`Region for rule ${index + 1}`} value={rule.region} onChange={(event) => update(index, { region: event.target.value })} /></div>
            </div>
            <div className="flex flex-wrap items-center gap-3"><span className="text-xs text-muted-foreground">{rule.audience} · weekdays</span>{WEEKDAYS.map(([weekday, label]) => <label key={weekday} className="flex items-center gap-1.5 text-xs"><Checkbox checked={rule.weekdays.includes(weekday)} onCheckedChange={(checked) => update(index, { weekdays: checked ? [...rule.weekdays, weekday] : rule.weekdays.filter((day) => day !== weekday) })} />{label}</label>)}<Button variant="ghost" size="sm" className="ml-auto text-destructive" onClick={() => setRules((current) => current.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" />Remove rule</Button></div>
          </div>) : <p className="text-sm text-muted-foreground">No source rules. Add one from the registered bots.</p>}
          <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={addRule} disabled={!settings.data.agents.length}><Plus className="h-4 w-4" />Add source rule</Button><Button disabled={save.isPending} onClick={() => save.mutate({ data: rules.map((rule) => ({ city: rule.city, agentId: rule.agentId, program: rule.program, region: rule.region, weekdays: rule.weekdays })) })}><Save className="h-4 w-4" />Save rules</Button></div>
        </div>
      </Panel>
      <Panel title="Calling rules" description="Fixed Phase A defaults; the concurrency cap is 20 for this app.">
        <div className="grid gap-3 text-sm md:grid-cols-2">
          <p>Rest after a call: <strong>15 days</strong>; employers: <strong>7 days</strong>.</p><p>Not interested rest: <strong>90 days</strong>.</p>
          <p>Hard to reach: <strong>3 unanswered evenings</strong>, 60-day rest, one final try.</p><p>Retire after <strong>5 never-answered evenings</strong> or a wrong number.</p>
          <p>Cooldown and recent-plan exclusion: <strong>7 days</strong>.</p><p>Holdout: <strong>1 in 10</strong>, fixed 15-day cycles from 18 Nov 2026; never employers.</p>
          <p>Build cutoff: <strong>16:45 IST</strong>; calling window 17:00–21:00; approval deadline 20:00.</p><p>List sizing: <strong>240 line-minutes ÷ (average call minutes × 1.5)</strong>; average starts at 2 minutes.</p>
        </div>
        <div className="mt-4 flex flex-wrap gap-2"><Button onClick={runBuild} disabled={buildMutation.isPending}>Build now</Button><Button variant="outline" onClick={runBuild} disabled={buildMutation.isPending}>Rebuild drafts</Button></div>
      </Panel>
      <Panel title="Contact status lookup" description="Checks the refreshed Autopilot status without changing it.">
        <form className="flex max-w-lg gap-2" onSubmit={(event) => { event.preventDefault(); lookupMutation.mutate({ data: { phone: lookupPhone } }); }}><Input aria-label="Status lookup phone" value={lookupPhone} onChange={(event) => setLookupPhone(event.target.value)} placeholder="10-digit mobile number" /><Button type="submit" disabled={lookupMutation.isPending}>Look up</Button></form>
        {lookupMutation.data ? <div className="mt-3 rounded-md border p-3 text-sm"><strong>{lookupMutation.data.status?.replaceAll("_", " ") ?? "Not found"}</strong>{lookupMutation.data.reason ? <p className="mt-1 text-muted-foreground">{lookupMutation.data.reason} · next due {lookupMutation.data.nextDue ?? "—"}</p> : <p className="mt-1 text-muted-foreground">No stored status; an eligible valid number is treated as New.</p>}</div> : null}
      </Panel>
      <Panel title="Do not call" description="Admin-managed exclusions. Numbers are never returned by the public cron route.">
        <form className="flex max-w-lg gap-2" onSubmit={(event) => { event.preventDefault(); addMutation.mutate({ data: { phone } }); }}><Input aria-label="Do-not-call phone" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="10-digit mobile number" /><Button type="submit" disabled={addMutation.isPending}>Add number</Button></form>
        {dnc.isPending ? <p className="mt-4 text-sm text-muted-foreground">Loading exclusions…</p> : dnc.isError ? <Button className="mt-4" variant="outline" size="sm" onClick={() => dnc.refetch()}>Retry exclusions</Button> : <ul className="mt-4 space-y-2">{dnc.data.length ? dnc.data.map((row) => <li key={row.phoneKey} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"><span className="font-mono">{row.phoneKey}</span><Button size="sm" variant="ghost" className="text-destructive" onClick={() => removeMutation.mutate({ data: { phone: row.phoneKey } })}>Remove</Button></li>) : <p className="text-sm text-muted-foreground">No admin-managed exclusions yet.</p>}</ul>}
      </Panel>
    </>}
  </div>;
}
