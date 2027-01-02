// Pilot Calls page: every call in the campaign data (call_rows) for one program, city and date range,
// newest first, 50 at a time. Clicking a row opens its transcript in a side sheet.
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { PageHeader } from "@/components/explain/PageHeader";
import { NoDataState } from "@/components/EmptyState";
import { Section } from "@/components/results-home/KpiStrip";
import { InfoTip } from "@/components/explain/InfoTip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CallDrawer } from "./CallDrawer";
import { campaignOf, extraColumnsFor, fmtDay, outcomeText, statusesFor, type CallsSearch } from "./calls-view";
import { fetchCallsList, CALLS_PAGE, type CallsCity, type CallsProgram, type CallsStatus } from "@/lib/calls-list.functions";
import { lastDays, todayIst } from "@/lib/results-home";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const fmtDur = (s: number | null) => { if (s == null) return "–"; const t = Math.round(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
const control = "h-11 rounded-md border bg-background px-3 text-sm sm:h-9";
const STATUS_LABEL: Record<CallsStatus, string> = { all: "All calls", answered: "Answered", unanswered: "Not answered", applied: "Applied to a job" };
const route = getRouteApi("/results_/calls");

export function CallsPage() {
  // Filters live in the page link, so a shared or reloaded link shows the same calls.
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const initial = lastDays(30);
  const program: CallsProgram = search.program ?? "kkb";
  const city: CallsCity = search.city ?? "Ghaziabad";
  const from = search.from ?? initial.from;
  const to = search.to ?? initial.to;
  const status: CallsStatus = search.status ?? "all";
  const setSearch = (next: CallsSearch) => void navigate({ search: (prev) => ({ ...prev, ...next }), replace: true });
  const [open, setOpen] = useState<{ id: string; label: string } | null>(null);
  const extra = extraColumnsFor(program);
  const listFn = useServerFn(fetchCallsList);
  const valid = !!from && !!to && from <= to;
  const q = useInfiniteQuery({
    queryKey: ["pilot-calls", program, city, from, to, status],
    queryFn: ({ pageParam }) => listFn({ data: { program, city, from, to, status, offset: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length * CALLS_PAGE : undefined),
    enabled: valid,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Calls"
        purpose="Every bot call in the campaign data behind Results, newest first. Open a call to read its transcript."
        toolbar={
          <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
            <div className="w-full space-y-1 text-xs text-muted-foreground sm:w-auto">
              <span>Program</span>
              {/* DKB has no "Applied to a job", so switching to it resets that filter. */}
              <SegmentedControl label="Program" size="md" value={program} className="flex"
                onChange={(p) => setSearch({ program: p, status: statusesFor(p).includes(status) ? search.status : undefined })}
                options={[["kkb", "KKB · job seekers"], ["dkb", "DKB · employers"]]} />
            </div>
            <div className="w-full space-y-1 text-xs text-muted-foreground sm:w-auto">
              <span>City</span>
              <SegmentedControl label="City" size="md" value={city} className="flex" onChange={(c) => setSearch({ city: c })}
                options={[["Ghaziabad", "Ghaziabad"], ["Hubli-Dharwad", "Hubli-Dharwad"]]} />
            </div>
            <div className="w-full space-y-1 text-xs text-muted-foreground sm:w-auto">
              <span>Dates</span>
              <DateRangePicker value={{ from, to }} onChange={(r) => setSearch(r)} today={todayIst()} label="Dates" className="flex w-full sm:w-60" />
            </div>
            <div className="w-full space-y-1 text-xs text-muted-foreground sm:w-auto">
              <span id="calls-status">Calls</span>
              <Select value={status} onValueChange={(v) => setSearch({ status: v as CallsStatus })}>
                <SelectTrigger aria-labelledby="calls-status" className={cn(control, "w-full sm:w-48")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {statusesFor(program).map((v) => <SelectItem key={v} value={v}>{STATUS_LABEL[v]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        }
      />

      <Section
        flush
        title="Calls"
        info={program === "kkb"
          ? "One row per job seeker call in the campaign data. Answered = the person picked up. Intent = the bot's 0-10 score of how interested the person was. Drop reason = why the call ended early, as the pipeline recorded it."
          : "One row per employer call in the campaign data. Answered = the employer picked up. Job status = what the employer said about the job they were called for."}
        description={valid ? `${program.toUpperCase()} · ${city} · ${fmtDay(from, from.slice(0, 4) !== to.slice(0, 4))} – ${fmtDay(to, from.slice(0, 4) !== to.slice(0, 4))}. Showing ${rows.length.toLocaleString("en-IN")}${q.hasNextPage ? "+" : ""} ${rows.length === 1 && !q.hasNextPage ? "call" : "calls"}.` : "Pick a From date on or before the To date."}
      >
        {!valid ? null : q.isPending ? <div className="p-4"><Skeleton className="h-64" /></div> : q.isError && !q.data ? (
          <div className="flex items-center justify-between gap-3 p-4 text-sm text-destructive">
            <span>Calls could not load. Try again.</span>
            <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => void q.refetch()}>Try again</Button>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-4"><NoDataState reason="no_results" onClearFilters={() => void navigate({ search: {}, replace: true })} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 font-medium">Campaign</th>
                  <th className="px-4 py-2 font-medium">Outcome</th>
                  <th className="px-4 py-2 font-medium text-right">Talk time</th>
                  {extra.includes("intent") ? <th className="hidden px-4 py-2 font-medium text-right sm:table-cell"><span className="inline-flex items-center gap-1">Intent<InfoTip label="Intent">The bot's 0-10 score of how interested the person was. Blank when the call never reached that point.</InfoTip></span></th> : null}
                  {extra.includes("drop") ? <th className="hidden px-4 py-2 font-medium sm:table-cell">Drop reason</th> : null}
                  {extra.includes("job") ? <th className="hidden px-4 py-2 font-medium sm:table-cell">Job status</th> : null}
                  <th className="w-8 px-2 py-2"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const label = `${campaignOf(r)}, ${fmtDay(r.campaign_date)}`;
                  const pick = () => setOpen({ id: r.call_id, label });
                  return (
                  <tr key={`${r.call_id}-${i}`} tabIndex={0} aria-label={`Open call ${r.call_id.slice(-6)}: ${label}`} className="group h-11 cursor-pointer border-t hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring" onClick={pick} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } }}>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">{fmtDay(r.campaign_date)}</td>
                    <td className="px-4 py-2">{campaignOf(r)}</td>
                    <td className="px-4 py-2">
                      <span className={cn("inline-flex items-center gap-1.5")}>
                        <span className={cn("size-1.5 rounded-full", r.applied_to_job ? "bg-emerald-600 dark:bg-emerald-400" : r.call_answered ? "bg-primary" : "bg-muted-foreground/40")} aria-hidden />
                        {(r.call_outcome && outcomeText(r.call_outcome)) || (r.call_answered ? "Answered" : "Not answered")}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtDur(r.call_duration_seconds)}</td>
                    {extra.includes("intent") ? <td className="hidden px-4 py-2 text-right tabular-nums sm:table-cell">{r.intent_score ?? "–"}</td> : null}
                    {extra.includes("drop") ? <td className="hidden px-4 py-2 text-muted-foreground sm:table-cell">{r.drop_reason || "–"}</td> : null}
                    {extra.includes("job") ? <td className="hidden px-4 py-2 text-muted-foreground sm:table-cell">{r.job_status || "–"}</td> : null}
                    <td className="px-2 py-2 text-muted-foreground"><ChevronRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" /></td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            {q.hasNextPage ? (
              <div className="border-t p-3 text-center">
                <Button variant="outline" size="sm" className="min-h-11 sm:min-h-0" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                  {q.isFetchingNextPage ? "Loading…" : q.isFetchNextPageError ? "Try again" : `Load ${CALLS_PAGE} more`}
                </Button>
                {q.isFetchNextPageError && !q.isFetchingNextPage ? <p role="alert" className="mt-2 text-xs text-destructive">The next calls could not load.</p> : null}
              </div>
            ) : null}
          </div>
        )}
      </Section>
      <CallDrawer program={program} callId={open?.id ?? null} label={open?.label} cityCampaign={city} open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }} />
    </div>
  );
}

