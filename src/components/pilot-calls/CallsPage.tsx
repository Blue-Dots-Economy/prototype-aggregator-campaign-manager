// Pilot Calls page: every call in the campaign data (call_rows) for one program, city and date range,
// newest first, 50 at a time. Clicking a row opens its transcript in a side sheet.
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Section } from "@/components/results-home/KpiStrip";
import { InfoTip } from "@/components/explain/InfoTip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CallDrawer } from "./CallDrawer";
import { fetchCallsList, CALLS_PAGE, type CallsCity, type CallsProgram, type CallsStatus } from "@/lib/calls-list.functions";
import { lastDays } from "@/lib/results-home";
import { cn } from "@/lib/utils";

const fmtDur = (s: number | null) => { if (s == null) return "–"; const t = Math.round(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
const control = "h-9 w-full rounded-md border bg-background px-3 text-sm";

export function CallsPage() {
  const initial = lastDays(30);
  const [program, setProgram] = useState<CallsProgram>("kkb");
  const [city, setCity] = useState<CallsCity>("Ghaziabad");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [status, setStatus] = useState<CallsStatus>("all");
  const [open, setOpen] = useState<string | null>(null);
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
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Calls</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every bot call in the campaign data behind Results, newest first. Click a call to read its transcript.
        </p>
      </div>

      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="space-y-1 text-xs text-muted-foreground">Program
          <select aria-label="Program" className={control} value={program} onChange={(e) => setProgram(e.target.value as CallsProgram)}>
            <option value="kkb">KKB · job seekers</option><option value="dkb">DKB · employers</option>
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">City
          <select aria-label="City" className={control} value={city} onChange={(e) => setCity(e.target.value as CallsCity)}>
            <option value="Ghaziabad">Ghaziabad</option><option value="Hubli-Dharwad">Hubli-Dharwad</option>
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">From
          <input aria-label="From" type="date" className={control} value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">To
          <input aria-label="To" type="date" className={control} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">Calls
          <select aria-label="Calls" className={control} value={status} onChange={(e) => setStatus(e.target.value as CallsStatus)}>
            <option value="all">All calls</option><option value="answered">Answered</option><option value="unanswered">Not answered</option><option value="applied">With an application</option>
          </select>
        </label>
      </div>

      <Section
        flush
        title="Calls"
        info="One row per call in the campaign data. Answered = the person picked up. Intent = the bot's 0-10 score of how interested the person was. Drop reason = why the call ended early, as the pipeline recorded it."
        description={valid ? `${program.toUpperCase()}, ${city}, ${from} to ${to}. Showing ${rows.length.toLocaleString("en-IN")}${q.hasNextPage ? "+" : ""} calls.` : "Pick a valid date range."}
      >
        {!valid ? null : q.isPending ? <div className="p-4"><Skeleton className="h-64" /></div> : q.isError ? (
          <div className="flex items-center justify-between gap-3 p-4 text-sm text-destructive">
            <span>Calls could not load: {(q.error as Error).message}</span>
            <Button size="sm" variant="outline" onClick={() => void q.refetch()}>Try again</Button>
          </div>
        ) : rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No calls match these filters.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 font-medium">Campaign</th>
                  <th className="px-4 py-2 font-medium">Outcome</th>
                  <th className="px-4 py-2 font-medium text-right">Talk time</th>
                  <th className="px-4 py-2 font-medium text-right"><span className="inline-flex items-center gap-1">Intent<InfoTip label="Intent">The bot's 0-10 score of how interested the person was. Blank when the call never reached that point.</InfoTip></span></th>
                  <th className="px-4 py-2 font-medium">Drop reason</th>
                  <th className="px-4 py-2 font-medium">Job status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.call_id}-${i}`} tabIndex={0} aria-label={`Open call ${r.call_id}`} className="cursor-pointer border-t hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none" onClick={() => setOpen(r.call_id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(r.call_id); } }}>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">{r.campaign_date ?? "–"}</td>
                    <td className="px-4 py-2">{[r.campaign_type, r.language, r.channel === "inbound" ? "inbound" : null].filter(Boolean).join(" · ") || "–"}</td>
                    <td className="px-4 py-2">
                      <span className={cn("inline-flex items-center gap-1.5")}>
                        <span className={cn("size-1.5 rounded-full", r.applied_to_job ? "bg-chart-3" : r.call_answered ? "bg-chart-1" : "bg-muted-foreground/40")} aria-hidden />
                        {r.call_outcome || (r.call_answered ? "Answered" : "Not answered")}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtDur(r.call_duration_seconds)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.intent_score ?? "–"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{r.drop_reason || "–"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{r.job_status || "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {q.hasNextPage ? (
              <div className="border-t p-3 text-center">
                <Button variant="outline" size="sm" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                  {q.isFetchingNextPage ? "Loading…" : `Load ${CALLS_PAGE} more`}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Section>
      <CallDrawer program={program} callId={open} cityCampaign={city} open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }} />
    </div>
  );
}

