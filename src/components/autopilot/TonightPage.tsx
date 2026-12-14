import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, ArrowRight, CalendarClock, RefreshCw, Settings } from "lucide-react";
import { tonightFn } from "@/lib/autopilot.functions";
import { AUTOPILOT_CITIES, cityLabel } from "@/lib/autopilot/model";
import type { PlanSummaryDto } from "@/lib/autopilot/types";
import { Panel } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

function state(plan: PlanSummaryDto | undefined): string {
  if (!plan) return "not built yet";
  if (plan.status === "draft" && !plan.completedAt) return "being built";
  if (plan.status === "draft") return "waiting for review; approval is not enabled yet";
  return plan.status;
}

function useTimeLeft(day: string): string | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); }, [day]);
  if (!now) return null;
  const left = Date.parse(`${day}T20:00:00+05:30`) - now.getTime();
  if (left <= 0) return "review deadline passed";
  const hours = Math.floor(left / 3_600_000);
  const minutes = Math.floor(left % 3_600_000 / 60_000);
  return `${hours} h ${minutes} m left`;
}

export function TonightPage({ day, onDay }: { day: string; onDay: (day: string) => void }) {
  const fetchTonight = useServerFn(tonightFn);
  const query = useQuery({ queryKey: ["autopilot-tonight", day], queryFn: () => fetchTonight({ data: { day } }) });
  const left = useTimeLeft(day);
  return <div className="space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2"><CalendarClock className="h-6 w-6 text-brand" />Tonight’s Autopilot</h1>
        <p className="mt-1 text-sm text-muted-foreground">Review the draft calling lists. Nothing is approved or dialled in Phase A.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" aria-label="Plan day" value={day} onChange={(event) => onDay(event.target.value)} className="w-40" />
        <Button asChild variant="outline"><Link to="/settings/autopilot"><Settings className="h-4 w-4" />Autopilot settings</Link></Button>
      </div>
    </header>
    <div className="rounded-md border border-brand/20 bg-brand-soft px-4 py-3 text-sm text-brand">
      Approval is disabled in Phase A. These plans never create, start, or update a Raya batch.
    </div>
    {query.isPending ? <Panel><p className="text-sm text-muted-foreground">Loading tonight’s plans…</p></Panel> : query.isError ? (
      <Panel><div className="flex items-center gap-3 text-sm text-destructive"><AlertCircle className="h-4 w-4" /><span>Could not load the plans.</span><Button variant="outline" size="sm" onClick={() => query.refetch()}><RefreshCw className="h-4 w-4" />Retry</Button></div></Panel>
    ) : <>
      <div className="grid gap-4 lg:grid-cols-2">
        {AUTOPILOT_CITIES.map((city) => {
          const plan = query.data.plans.find((item) => item.city === city);
          return <Panel key={city} title={cityLabel(city)} description={`${day} · ${left ?? "review deadline 20:00 IST"}`}>
            <div className="space-y-4">
              <p className="text-sm leading-6"><strong>{plan?.lists ?? 0} lists</strong>, <strong>{(plan?.people ?? 0).toLocaleString()} people</strong>, <strong>{plan?.lines ?? 0} lines</strong> — {state(plan)}.</p>
              <div className="flex items-center justify-between gap-3">
                <Badge variant={plan?.status === "draft" ? "secondary" : "outline"}>{plan?.status ?? "missing"}</Badge>
                {plan ? <Button asChild size="sm"><Link to="/tonight/$city" params={{ city }} search={{ day, page: 1 }}>Review lists<ArrowRight className="h-4 w-4" /></Link></Button> : <span className="text-xs text-muted-foreground">Build from Autopilot settings</span>}
              </div>
              {plan?.warnings.length ? <ul className="space-y-1 text-xs text-muted-foreground">{plan.warnings.map((warning) => <li key={warning}>• {warning}</li>)}</ul> : null}
            </div>
          </Panel>;
        })}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Manual batches today" description="Already recorded launches, shown for context only.">
          {query.data.manualBatches.length ? <ul className="space-y-2 text-sm">{query.data.manualBatches.map((batch) => <li key={batch.batchId} className="rounded-md border p-3"><div className="font-medium">{batch.name || batch.batchId}</div><div className="text-xs text-muted-foreground">{batch.agent || "Unknown bot"} · {batch.program.toUpperCase()}</div></li>)}</ul> : <p className="text-sm text-muted-foreground">No manual batches recorded today.</p>}
        </Panel>
        <Panel title="Last night’s result" description="Outbound, non-test calls in the local Raya mirror.">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div><div className="text-2xl font-semibold">{query.data.lastNight.calls}</div><div className="text-xs text-muted-foreground">Calls</div></div>
            <div><div className="text-2xl font-semibold">{query.data.lastNight.connected}</div><div className="text-xs text-muted-foreground">Connected</div></div>
            <div><div className="text-2xl font-semibold">{query.data.lastNight.people}</div><div className="text-xs text-muted-foreground">People</div></div>
          </div>
        </Panel>
      </div>
    </>}
  </div>;
}
