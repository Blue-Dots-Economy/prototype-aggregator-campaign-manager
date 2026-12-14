import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/auth/context";
import { Panel } from "@/components/Panel";
import { PageHeader } from "@/components/explain/PageHeader";
import { ErrorState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { ResultsLoading, ResultsReport } from "@/components/results/ResultsReport";
import { CITY_LABELS } from "@/lib/results-cities";
import { addDays, parseResultsFilters, todayIst } from "@/lib/results.model";
import { getResultsFilterOptions, getResultsInsights, getResultsOverview, getResultsRecentCampaigns } from "@/lib/results.functions";
import { cn } from "@/lib/utils";
export const Route = createFileRoute("/results")({
  validateSearch: (raw: Record<string, unknown>): { from?: string; to?: string; program?: string; city?: string; agentId?: string; direction?: string } => {
    const out: { from?: string; to?: string; program?: string; city?: string; agentId?: string; direction?: string } = {};
    for (const key of ["from", "to", "program", "city", "agentId", "direction"] as const) { if (raw[key] !== undefined) { if (typeof raw[key] !== "string") throw new Error("Results filters must be text"); out[key] = raw[key]; } }
    return out;
  },
  head: () => ({ meta: [{ title: "Results | Blue Dots Dashboard" }, { name: "description", content: "Read-only Raya call outcomes, campaign conversion and city reporting." }, { property: "og:title", content: "Results | Blue Dots Dashboard" }, { property: "og:description", content: "Raya call outcomes, campaign conversion and city reporting." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: ResultsPage,
});
function ResultsPage() {
  const search = Route.useSearch(); const navigate = Route.useNavigate(); const { session } = useAuth();
  const optionsFn = useServerFn(getResultsFilterOptions); const overviewFn = useServerFn(getResultsOverview); const insightsFn = useServerFn(getResultsInsights); const campaignsFn = useServerFn(getResultsRecentCampaigns);
  const options = useQuery({ queryKey: ["results-options", session?.email], queryFn: () => optionsFn({ data: {} }), staleTime: 60000 });
  const lastDay = options.data?.reduce((last, a) => a.last_day && a.last_day > last ? a.last_day : last, "") || todayIst();
  const firstDay = options.data?.reduce((first, a) => a.first_day && a.first_day < first ? a.first_day : first, lastDay) || lastDay;
  let filters; let validationError: string | null = null;
  try { filters = parseResultsFilters({ ...search, from: search.from ?? addDays(lastDay, -29), to: search.to ?? lastDay }); } catch (error) { validationError = error instanceof Error ? error.message : "Invalid filters"; }
  const effective = filters && filters.from && filters.to ? { ...filters, from: filters.from, to: filters.to } : null;
  const enabled = !!options.data && !!effective;
  const query = { staleTime: 60000, placeholderData: keepPreviousData, enabled };
  const overview = useQuery({ ...query, queryKey: ["results-overview", session?.email, effective], queryFn: () => overviewFn({ data: effective! }) });
  const insights = useQuery({ ...query, queryKey: ["results-insights", session?.email, effective], queryFn: () => insightsFn({ data: effective! }) });
  const campaigns = useQuery({ ...query, queryKey: ["results-campaigns", session?.email, effective], queryFn: () => campaignsFn({ data: effective! }) });
  const clear = () => navigate({ to: "/results", search: {} });
  const set = (key: keyof typeof search, value: string) => navigate({ to: "/results", search: (prev) => { const next = { ...prev }; if (value) next[key] = value; else delete next[key]; if (key === "city" || key === "program") delete next.agentId; return next; } });
  const available = options.data?.filter((a) => (!search.city || a.city === search.city) && (!search.program || a.program === search.program)) ?? [];
  const control = (active: boolean) => cn("h-9 w-full rounded-md border bg-background px-3 text-sm", active && "border-brand bg-brand-soft text-brand");
  const updating = !!overview.data && (overview.isFetching || insights.isFetching || campaigns.isFetching);
  return <div className="space-y-6">
    <PageHeader title="Results" purpose="What the bots achieved in the selected dates: connects, engagement, applications and location capture." sources={["raya"]} asOf="Call outcomes from stored Raya calls · test calls excluded · IST dates" actions={updating ? <span className="text-xs text-muted-foreground" role="status">Updating…</span> : undefined} />
    <Panel title="Filters" description="Date presets end at the latest stored call day. All stored is limited to the latest 366 days.">
      <div className="mb-4 flex flex-wrap gap-2">{[1, 7, 30, 90].map((days) => <Button key={days} size="sm" variant={effective?.from === addDays(lastDay, 1 - days) && effective?.to === lastDay ? "default" : "outline"} onClick={() => navigate({ to: "/results", search: (prev) => ({ ...prev, from: addDays(lastDay, 1 - days), to: lastDay }) })}>{days} {days === 1 ? "day" : "days"}</Button>)}<Button size="sm" variant="outline" onClick={() => navigate({ to: "/results", search: (prev) => ({ ...prev, from: firstDay < addDays(lastDay, -365) ? addDays(lastDay, -365) : firstDay, to: lastDay }) })}>All stored</Button><Button size="sm" variant="ghost" onClick={clear}>Clear filters</Button></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <label className="space-y-1 text-xs text-muted-foreground">From<input aria-label="From" type="date" className={control(!!search.from)} value={search.from ?? effective?.from ?? ""} onChange={(e) => set("from", e.target.value)} /></label>
        <label className="space-y-1 text-xs text-muted-foreground">To<input aria-label="To" type="date" className={control(!!search.to)} value={search.to ?? effective?.to ?? ""} onChange={(e) => set("to", e.target.value)} /></label>
        <label className="space-y-1 text-xs text-muted-foreground">City<select aria-label="City" className={control(!!search.city)} value={search.city ?? ""} onChange={(e) => set("city", e.target.value)}><option value="">Both cities</option>{Object.entries(CITY_LABELS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
        <label className="space-y-1 text-xs text-muted-foreground">Program<select aria-label="Program" className={control(!!search.program)} value={search.program ?? ""} onChange={(e) => set("program", e.target.value)}><option value="">Both programs</option><option value="kkb">KKB</option><option value="dkb">DKB</option></select></label>
        <label className="space-y-1 text-xs text-muted-foreground">Agent<select aria-label="Agent" className={control(!!search.agentId)} value={search.agentId ?? ""} onChange={(e) => set("agentId", e.target.value)}><option value="">All agents</option>{available.map((a) => <option key={a.agent_id} value={a.agent_id}>{a.agent_name || a.agent_id}</option>)}</select></label>
        <label className="space-y-1 text-xs text-muted-foreground">Direction<select aria-label="Direction" className={control(!!search.direction)} value={search.direction ?? ""} onChange={(e) => set("direction", e.target.value)}><option value="">Both</option><option value="outbound">Outbound</option><option value="inbound">Inbound</option></select></label>
      </div>
    </Panel>
    {validationError ? <Panel title="Invalid filters"><p role="alert" className="text-sm text-destructive">{validationError}</p><Button variant="outline" className="mt-3" onClick={clear}>Clear filters</Button></Panel> : options.isError ? <ErrorState title="Results could not load" message={options.error.message} onRetry={() => void options.refetch()} /> : overview.isError ? <ErrorState title="Results could not load" message={overview.error.message} onRetry={() => void overview.refetch()} /> : !overview.data || !effective ? <ResultsLoading /> : overview.data.kpis.calls === 0 ? <Panel title="No calls match these filters"><p className="py-4 text-sm text-muted-foreground">No stored Raya calls match this view. Results does not start a sync or backfill.</p><Button variant="outline" onClick={clear}>Clear filters</Button></Panel> : <ResultsReport data={overview.data} filters={effective} insights={insights.isError ? undefined : insights.data} campaigns={campaigns.isError ? undefined : campaigns.data} insightsLoading={insights.isPending} campaignsLoading={campaigns.isPending} insightsError={insights.isError} campaignsError={campaigns.isError} onRetryInsights={() => void insights.refetch()} onRetryCampaigns={() => void campaigns.refetch()} />}
  </div>;
}
