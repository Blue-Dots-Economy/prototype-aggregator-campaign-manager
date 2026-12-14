import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useAuth } from "@/auth/context";
import { useProgram } from "@/programs/context";
import { rayaKeyStatus } from "@/lib/raya.functions";
import { getOverrides, setOverrides, useProgramOverrides } from "@/lib/program-overrides";
import { CONCURRENCY_CAP_DEFAULT, getConcurrencyCap, setConcurrencyCap } from "@/lib/concurrency-cap";
import { PageHeader } from "@/components/explain/PageHeader";
import { Panel } from "@/components/Panel";
import { ConnectionsSection } from "@/components/settings/ConnectionsSection";
import { AgentsSection } from "@/components/settings/AgentsSection";
import { UsersRolesSection } from "@/components/settings/UsersRolesSection";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// What each role can open (from ROLE_ROUTES in src/auth/permissions.ts), in plain words.
const ROLES: Array<[string, string]> = [
  ["Admin", "Everything, including Settings, launching calls and Data & sync."],
  ["JFC", "Campaigns, Campaign Launcher, Call Checker, Bot Doctor, results, My Bluedots and Supply and demand."],
  ["JFC read only", "The same pages as JFC apart from the Launcher, and cannot submit reviews. Set outside this list."],
  ["Owner, Coordinator", "My Bluedots, campaign overview, campaigns, results and Call Checker."],
  ["Ecosystem", "Supply and demand, My Bluedots, campaign overview and results."],
  ["Reviewer", "My Bluedots, campaign overview, campaigns, results and Call Checker, where they listen to calls and log quality."],
  ["VoicEra", "Hubli-Dharwad calls from 2 Dec only: overview, results and Call Checker, listening only. Set outside this list."],
];

function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{note}</p>
      </div>
      {children}
    </section>
  );
}

/**
 * Pilot Settings, split by who a change reaches. The existing sections are reused as they are;
 * the two panels that only live in settings.tsx (theme, staging sheet) come in as slots.
 */
export function SettingsPilot({ appearance, exportSheet }: { appearance: ReactNode; exportSheet: ReactNode }) {
  const { isAdmin } = useAuth();
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" purpose="Connect sources and manage people. Shared settings change the dashboard for everyone; browser settings change only this browser." />
      <Tabs defaultValue="shared">
        <TabsList>
          <TabsTrigger value="shared">Shared for everyone</TabsTrigger>
          <TabsTrigger value="browser">This browser only</TabsTrigger>
        </TabsList>
        <TabsContent value="shared" className="mt-4 space-y-8">
          <Group title="Data sources" note="Saved on the server. Every login reads from these sheets and agents.">
            <ConnectionsSection />
            <AgentsSection />
            {exportSheet}
            <RayaKeyStatus />
          </Group>
          {isAdmin && (
            <Group title="People and roles" note="Who can sign in and what they see. Reviewers are users with the Reviewer role.">
              <Panel title="What each role can open">
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[11rem_1fr]">
                  {ROLES.map(([role, what]) => (
                    <div key={role} className="contents">
                      <dt className="font-medium">{role}</dt>
                      <dd className="text-muted-foreground">{what}</dd>
                    </div>
                  ))}
                </dl>
              </Panel>
              <UsersRolesSection confirmDeactivate />
            </Group>
          )}
        </TabsContent>
        <TabsContent value="browser" className="mt-4 space-y-8">
          <Group title="This browser only" note="Stored in this browser. Other people, and your other devices, do not see these.">
            {appearance}
            <CapSetting />
            <ProgramDefaults />
          </Group>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function RayaKeyStatus() {
  const fn = useServerFn(rayaKeyStatus);
  const q = useQuery({ queryKey: ["raya-key-status"], queryFn: () => fn(), staleTime: 5 * 60_000 });
  return (
    <Panel title="Raya API key" description="A server secret. It is never sent to the browser.">
      <p className="text-sm">
        {q.isLoading ? "Checking" : q.isError ? <span className="text-destructive">Could not check: {q.error.message}</span>
          : q.data?.configured ? "Set on the server." : <span className="text-destructive">Not set. Calls cannot start until RAYA_API_KEY is added to the server secrets.</span>}
      </p>
    </Panel>
  );
}

function CapSetting() {
  const [cap, setCap] = useState(() => getConcurrencyCap());
  return (
    <Panel title="Concurrent call cap" description={`How many calls the Launcher in this browser lets run at once. Default ${CONCURRENCY_CAP_DEFAULT}, Raya's account limit.`}>
      <div className="flex max-w-sm items-end gap-3">
        <div className="flex-1">
          <Label htmlFor="pilot-cap" className="text-xs">Calls at once</Label>
          <Input id="pilot-cap" type="number" min={1} max={500} value={cap} onChange={(e) => setCap(Math.max(1, Number(e.target.value) || CONCURRENCY_CAP_DEFAULT))} className="mt-1" />
        </div>
        <Button onClick={() => { setConcurrencyCap(cap); toast.success(`Cap set to ${cap} in this browser`); }}>Save in this browser</Button>
      </div>
    </Panel>
  );
}

function ProgramDefaults() {
  const { config, programId } = useProgram();
  const [agentId, setAgentId] = useState("");
  const [sheetUrl, setSheetUrl] = useState("");
  const saved = useProgramOverrides(programId);
  const changed = !!(saved.rayaAgentId || saved.sheetCsvUrl);

  useEffect(() => {
    const o = getOverrides(programId);
    setAgentId(o.rayaAgentId ?? config.rayaAgentId ?? "");
    setSheetUrl(o.sheetCsvUrl ?? config.sheetCsvUrl ?? "");
  }, [programId, config]);

  const reset = () => {
    if (!confirm(`Clear the ${config.label} agent and sheet saved in this browser and go back to the program defaults?`)) return;
    setOverrides(programId, {});
    setAgentId(config.rayaAgentId ?? "");
    setSheetUrl(config.sheetCsvUrl ?? "");
    toast.success("Back to program defaults");
  };

  return (
    <Panel title={`${config.label} agent and sheet`} description="Overrides for this browser only. Used when the program has no agent or sheet set under Shared.">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="pilot-agent" className="text-xs">Raya agent id</Label>
          <Input id="pilot-agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} placeholder="agt_abc123" className="mt-1 font-mono" />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="pilot-sheet" className="text-xs">Sheet CSV link</Label>
          <Input id="pilot-sheet" value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} placeholder="https://docs.google.com/.../pub?output=csv" className="mt-1" />
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t pt-3 sm:col-span-2">
          <Button variant="outline" onClick={reset} disabled={!changed}>Reset to defaults</Button>
          <Button onClick={() => { setOverrides(programId, { rayaAgentId: agentId, sheetCsvUrl: sheetUrl }); toast.success("Saved in this browser"); }}>Save in this browser</Button>
        </div>
      </div>
    </Panel>
  );
}
