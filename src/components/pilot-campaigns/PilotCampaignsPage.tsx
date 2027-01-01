// Pilot Campaigns list: bluedotsdashboard's Campaigns page (header, stage tabs with counts,
// search, table) on this app's campaign requests, live Raya batches and finished campaign list.
// Read-only: rows only link to the campaign page.
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/explain/PageHeader";
import { Panel } from "@/components/Panel";
import { ErrorState } from "@/components/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { HubliUnavailableNotice } from "@/components/HubliUnavailableNotice";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { TABS, campaignParam, countTabs, filterRows, type CampaignRow, type Tab, fmtDay, fmtInt, fmtPct } from "@/lib/pilot-campaigns";
import { useProgram } from "@/programs/context";
import { registry, type ProgramId } from "@/programs/registry";
import { usePilotCampaignRows } from "./hooks";
import { StageBadge } from "./parts";

export function PilotCampaignsPage() {
  const { programId, setProgramId } = useProgram();
  const config = registry[programId];
  const { rows, loading, error, refetch, requestsError, liveError, kaUnavailable } = usePilotCampaignRows(config);
  const [tab, setTab] = useState<Tab>("all");
  const [text, setText] = useState("");
  const counts = useMemo(() => countTabs(rows), [rows]);
  const shown = useMemo(() => filterRows(rows, tab, text), [rows, tab, text]);

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="space-y-4">
      <PageHeader
        title="Campaigns"
        purpose="Every campaign from plan to results. Open one to see its plan and how it did."
        sources={["snapshot", "raya"]}
        actions={
          <div className="inline-flex rounded-md border border-border bg-card p-0.5 text-xs" role="group" aria-label="Program">
            {(["kkb", "dkb"] as ProgramId[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={programId === id}
                onClick={() => setProgramId(id)}
                className={cn("min-h-11 px-3 py-1.5 rounded transition-colors sm:min-h-0", programId === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {id.toUpperCase()}
              </button>
            ))}
          </div>
        }
        toolbar={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                aria-label="Search campaigns by name, agent or region"
                placeholder="Name, agent or region"
                className="h-11 pl-8 sm:h-9"
                maxLength={100}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
            <TabsList className="h-auto max-w-full flex-wrap justify-start gap-0.5 p-0.5">
              {TABS.map(([t, label]) => (
                <TabsTrigger key={t} value={t} className="min-h-11 px-2.5 py-1 text-xs sm:min-h-0 sm:text-sm">
                  {label}
                  {!loading ? <span className="ml-1.5 tabular-nums text-muted-foreground">{fmtInt(counts[t])}</span> : null}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        }
      />
      {kaUnavailable && !error ? <HubliUnavailableNotice /> : null}
      {programId === "dkb" ? <p className="text-xs text-muted-foreground">DKB calls saved without a campaign name are not listed here. They still count in the totals on Results and Campaign Overview.</p> : null}
      {requestsError ? (
        <Alert><AlertDescription><span title={requestsError}>Planned and scheduled requests could not load, so those tabs may be empty. Refresh to try again.</span></AlertDescription></Alert>
      ) : null}
      {liveError ? (
        <Alert><AlertDescription><span title={liveError}>Live calls could not load, so Running may be incomplete. Refresh to try again.</span></AlertDescription></Alert>
      ) : null}
      <TabsContent value={tab} className="mt-0">
        {loading ? (
          <Panel>
            <div className="space-y-3" role="status" aria-busy="true" aria-label="Loading campaigns">
              {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          </Panel>
        ) : error ? (
          <ErrorState title="Campaigns could not be loaded" message="The campaign list is unavailable. Please try again." onRetry={refetch} />
        ) : (
          <Panel className="p-0 overflow-hidden">
            {shown.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium">{text.trim() ? "No campaign matches" : "No campaigns here"}</p>
                <p className="mt-1 text-xs text-muted-foreground">{text.trim() ? "Try another name, agent or region, or clear the search." : "Nothing at this stage yet."}</p>
              </div>
            ) : (
              <Table>
                <caption className="sr-only">Campaigns with their stage, contacts and calls</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Campaign</TableHead>
                    <TableHead className="hidden sm:table-cell">Stage</TableHead>
                    <TableHead className="hidden lg:table-cell">Day</TableHead>
                    <TableHead className="hidden lg:table-cell text-right">Contacts</TableHead>
                    <TableHead className="hidden sm:table-cell text-right">Calls or rows</TableHead>
                    <TableHead className="hidden sm:table-cell text-right">Answered</TableHead>
                    <TableHead className="hidden sm:table-cell">Last activity</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((c) => <Row key={c.key} c={c} program={programId} />)}
                </TableBody>
              </Table>
            )}
          </Panel>
        )}
      </TabsContent>
    </Tabs>
  );
}

function Row({ c, program }: { c: CampaignRow; program: ProgramId }) {
  return (
    <TableRow>
      <TableCell>
        <div className="min-w-32 max-w-64 lg:max-w-80">
          <Link
            to="/results/campaigns/$campaign"
            params={{ campaign: campaignParam(c) }}
            search={{ date: c.day ?? undefined, program, region: c.region === "GZB" || c.region === "KA" ? c.region : undefined, channel: undefined, row: c.key }}
            className="rounded-sm font-medium text-foreground hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="line-clamp-2 break-words" title={c.name}>{c.name}</span>
          </Link>
          <p className="truncate text-xs text-muted-foreground">{c.sub ?? "—"}</p>
          {c.day ? <p className="text-xs text-muted-foreground lg:hidden">{fmtDay(c.day)}</p> : null}
          <StageBadge stage={c.stage} className="mt-1 sm:hidden" />
          {c.stage === "declined" && c.request?.decline_reason ? (
            <p className="truncate text-xs text-destructive" title={c.request.decline_reason}>{c.request.decline_reason}</p>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="hidden sm:table-cell"><StageBadge stage={c.stage} /></TableCell>
      <TableCell className="hidden lg:table-cell whitespace-nowrap">{fmtDay(c.day)}</TableCell>
      <TableCell className="hidden lg:table-cell text-right tabular-nums">{fmtInt(c.contacts)}</TableCell>
      <TableCell className="hidden sm:table-cell text-right tabular-nums">{fmtInt(c.calls)}{c.result ? <span className="block text-xs text-muted-foreground">rows uploaded</span> : null}</TableCell>
      <TableCell className="hidden sm:table-cell text-right tabular-nums">{c.calls && c.connected != null ? fmtPct(c.connected, c.calls) : "—"}{c.result && c.calls ? <span className="block text-xs text-muted-foreground">of rows</span> : null}</TableCell>
      <TableCell className="hidden sm:table-cell whitespace-nowrap">{fmtDay(c.lastActivity)}</TableCell>
    </TableRow>
  );
}
