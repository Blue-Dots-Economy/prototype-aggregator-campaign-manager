import { useEffect, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, AlertTriangle, ArrowRight, RefreshCw, Settings } from "lucide-react";
import { getPlanFn, tonightFn } from "@/lib/autopilot.functions";
import { AUTOPILOT_CITIES, AUTOPILOT_DEFAULTS, cityLabel, istDay, SCHEDULED_CITIES } from "@/lib/autopilot/model";
import type { PlanDetailDto, PlanSummaryDto, TonightDto } from "@/lib/autopilot/types";
import { restRulesApplied, timeLeft } from "@/lib/v2/ops-tonight";
import { useConcurrencyUsage } from "@/hooks/useConcurrencyUsage";
import { Panel } from "@/components/Panel";
import { PageHeader } from "@/components/explain/PageHeader";
import { TermLabel } from "@/components/explain/TermLabel";
import { FreshnessChip } from "@/components/v2/FreshnessChip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSyncFreshness } from "./useSyncFreshness";

const nf = new Intl.NumberFormat("en-IN");
const BUILD_CUTOFF = AUTOPILOT_DEFAULTS.buildCutoff;
const REVIEW_DEADLINE = "20:00";

/** Ticks every second so the cut-off countdowns stay live. Null until mounted (no SSR mismatch). */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function stateText(plan: PlanSummaryDto | undefined): string {
  if (!plan) return "Not built yet";
  if (plan.status === "draft" && !plan.completedAt) return "Being built";
  if (plan.status === "draft") return "Waiting for review";
  if (plan.status === "approved" && plan.launchStatus === "scheduled") return "Approved; scheduled for 17:00 IST";
  if (plan.status === "approved" && plan.launchStatus === "started") return "Approved; started";
  if (plan.status === "approved" && plan.launchStatus === "failed") return "Approved; lists failed";
  if (plan.status === "approved") return "Approved; preparing lists";
  return plan.status.charAt(0).toUpperCase() + plan.status.slice(1);
}

function Fact({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return <div className="grid grid-cols-[9.5rem_1fr] gap-3 border-b py-2.5 text-sm last:border-0">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="min-w-0">{children}</dd>
  </div>;
}

function Countdown({ day, at }: { day: string; at: string }) {
  const now = useNow();
  if (now === null) return <span>{at} IST</span>;
  const left = timeLeft(day, at, now);
  return <span className={left.passed ? "text-muted-foreground" : "font-medium tabular-nums"}>{at} IST · {left.text}</span>;
}

function CityCard({ city, day, plan, detail, freeLines }: {
  city: (typeof AUTOPILOT_CITIES)[number]; day: string; plan?: PlanSummaryDto; detail?: PlanDetailDto | null;
  freeLines: string;
}) {
  const rest = detail ? restRulesApplied(detail.items) : null;
  return <section aria-labelledby={`city-${city}`} className="rounded-xl border bg-card p-5">
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 id={`city-${city}`} className="text-lg font-semibold">{cityLabel(city)}</h2>
        <p className="text-xs text-muted-foreground">{day}</p>
      </div>
      <Badge variant={plan?.status === "draft" ? "secondary" : "outline"}>{stateText(plan)}</Badge>
    </div>
    <dl className="mt-4">
      <Fact label={<TermLabel id="ap-lists">Lists</TermLabel>}>{plan ? nf.format(plan.lists) : "None"}</Fact>
      <Fact label={<TermLabel id="ap-people">People</TermLabel>}>{plan ? nf.format(plan.people) : "None"}</Fact>
      <Fact label="Rest rules applied">
        {!plan ? "None" : !rest ? <span className="text-muted-foreground">Loading…</span> : rest.total === 0 ? "Nobody held back" : <>
          <span className="font-medium">{nf.format(rest.total)} held back</span>
          <span className="block text-xs text-muted-foreground">{rest.parts.map(([reason, n]) => `${reason}: ${nf.format(n)}`).join(", ")}</span>
        </>}
      </Fact>
      <Fact label={<TermLabel id="ap-lines">Lines</TermLabel>}>{plan ? `${nf.format(plan.lines)} planned` : "None"}<span className="block text-xs text-muted-foreground">{freeLines}</span></Fact>
      <Fact label="Build cut-off"><Countdown day={day} at={BUILD_CUTOFF} /></Fact>
      <Fact label="Review deadline"><Countdown day={day} at={REVIEW_DEADLINE} /></Fact>
    </dl>
    {plan?.failedLists ? <p className="mt-3 text-xs text-destructive">{plan.failedLists} list{plan.failedLists === 1 ? "" : "s"} failed; open the plan for reasons.</p> : null}
    {plan?.warnings.length ? <ul className="mt-3 space-y-1 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">{plan.warnings.map((w) => <li key={w}>{w}</li>)}</ul> : null}
    <div className="mt-4 flex flex-wrap items-center gap-2">
      {plan
        ? <Button asChild variant="outline"><Link to="/tonight/$city" params={{ city }} search={{ day, page: 1 }}>Review and approve lists<ArrowRight className="h-4 w-4" /></Link></Button>
        : <span className="text-xs text-muted-foreground">Build drafts from Autopilot settings before {BUILD_CUTOFF} IST.</span>}
    </div>
  </section>;
}

function LastNight({ data, rayaEmpty }: { data: TonightDto["lastNight"]; rayaEmpty: boolean }) {
  const none = data.calls === 0;
  return <Panel title="Last night's result" term="ap-last-night" description="Outbound, non-test calls in the local Raya copy, both cities together (the stored data is not split by city).">
    {none ? <p className="text-sm text-muted-foreground">{rayaEmpty ? "No result: the Raya copy holds no calls." : "No calls recorded last night."}</p> : <dl className="grid grid-cols-3 gap-3">
      {([["Calls", data.calls], ["Connected", data.connected], ["People dialled", data.people]] as const).map(([label, n]) => <div key={label}>
        <dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-2xl font-semibold tabular-nums">{nf.format(n)}</dd>
      </div>)}
    </dl>}
  </Panel>;
}

export function TonightBoard({ day, onDay }: { day: string; onDay: (day: string) => void }) {
  const fetchTonight = useServerFn(tonightFn);
  const fetchPlan = useServerFn(getPlanFn);
  // Same key family as PlanPage, so draft edits there refresh this board.
  const query = useQuery({ queryKey: ["autopilot", "tonight", day], queryFn: () => fetchTonight({ data: { day } }) });
  const plans = query.data?.plans ?? [];
  const details = useQueries({ queries: plans.map((plan) => ({
    queryKey: ["autopilot", "plan", plan.id, 1], queryFn: () => fetchPlan({ data: { planId: plan.id, page: 1 } }),
  })) });
  const freshness = useSyncFreshness();
  const usage = useConcurrencyUsage({ enabled: day === istDay() });
  const freeLines = day !== istDay() ? "Free lines shown for today only"
    : usage.data?.available != null ? `${nf.format(usage.data.available)} of ${nf.format(usage.data.cap)} free now, shared by both cities`
    : usage.isError || usage.data ? "Free lines unavailable" : "Checking free lines…";

  return <div className="space-y-6">
    <PageHeader title="Call Planner" purpose={`Approve tonight's calling lists for each city. Drafts build until ${BUILD_CUTOFF} IST and need review by ${REVIEW_DEADLINE} IST.`} sources={["app", "raya"]}
      asOf={<FreshnessChip sources={freshness.chip(["raya"])} />}
      actions={<>
        <Input type="date" aria-label="Plan day" value={day} onChange={(event) => onDay(event.target.value)} className="w-40" />
        <Button asChild variant="outline"><Link to="/settings/autopilot"><Settings className="h-4 w-4" />Autopilot settings</Link></Button>
      </>} />
    {freshness.rayaEmpty && <div role="alert" className="flex items-start gap-3 rounded-xl border-2 border-destructive bg-destructive/10 p-4 text-sm">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
      <div>
        <p className="font-semibold text-destructive">Raya data is empty. Do not trust these lists yet.</p>
        <p className="mt-1 text-foreground">The local Raya copy holds 0 calls, so everyone looks New, rest rules cannot see who was called recently, and last night shows nothing. Check <Link to="/data" className="font-medium underline">Data and sync</Link> before approving.</p>
      </div>
    </div>}
    <p className="rounded-md border border-brand/20 bg-brand-soft px-4 py-3 text-sm text-brand">Approval runs a final safety re-check, removes anyone no longer callable, and schedules or starts each eligible list on Raya.</p>
    {query.isPending ? <Panel><p className="text-sm text-muted-foreground">Loading tonight's plans…</p></Panel> : query.isError ? (
      <Panel><div className="flex items-center gap-3 text-sm text-destructive"><AlertCircle className="h-4 w-4" /><span>Could not load the plans.</span><Button variant="outline" size="sm" onClick={() => query.refetch()}><RefreshCw className="h-4 w-4" />Retry</Button></div></Panel>
    ) : <>
      <div className="grid gap-4 lg:grid-cols-2">
        {SCHEDULED_CITIES.map((city) => {
          const index = plans.findIndex((p) => p.city === city);
          return <CityCard key={city} city={city} day={day} plan={plans[index]} detail={index >= 0 ? details[index]?.data : undefined} freeLines={freeLines} />;
        })}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <LastNight data={query.data.lastNight} rayaEmpty={freshness.rayaEmpty} />
        <Panel title="Manual batches today" description="Launches already recorded, for context only.">
          {query.data.manualBatches.length ? <ul className="space-y-2 text-sm">{query.data.manualBatches.map((batch) => <li key={batch.batchId} className="rounded-md border p-3"><div className="font-medium">{batch.name || batch.batchId}</div><div className="text-xs text-muted-foreground">{batch.agent || "Unknown bot"} · {batch.program.toUpperCase()}</div></li>)}</ul> : <p className="text-sm text-muted-foreground">No manual batches recorded today.</p>}
        </Panel>
      </div>
    </>}
  </div>;
}
