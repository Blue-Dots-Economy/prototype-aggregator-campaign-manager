// Bot Doctor for the Results pilot: fixed-rule findings on the latest answered calls of the
// campaign data (call_rows), in the Results look. Nothing is stored; each view is read fresh.
import { Fragment, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight } from "lucide-react";
import { KpiStrip, KpiTile, Section } from "@/components/results-home/KpiStrip";
import { InfoTip } from "@/components/explain/InfoTip";
import { CallDrawer } from "@/components/pilot-calls/CallDrawer";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/explain/PageHeader";
import { fetchBotDoctor, type BotDoctorInput } from "@/lib/bot-doctor-campaign.functions";
import type { DoctorIssue } from "@/lib/bot-doctor/campaign";
import { fmtInt, fmtPct } from "@/lib/bot-doctor/format";
import { lastDays } from "@/lib/results-home";
import { cn } from "@/lib/utils";

const PRIORITY_STYLE: Record<DoctorIssue["priority"], string> = {
  High: "border-destructive/30 bg-destructive/10 text-destructive",
  Mid: "border-chart-4/40 bg-chart-4/10 text-foreground",
  Low: "border-border bg-muted text-muted-foreground",
};
const control = "h-11 rounded-md border bg-background px-3 text-sm sm:h-9";

export function BotDoctorPage() {
  const [filters, setFilters] = useState<Required<BotDoctorInput>>(() => ({ ...lastDays(7), state: "all", program: "all" }));
  const [open, setOpen] = useState<string | null>(null);
  const [call, setCall] = useState<{ program: "kkb" | "dkb"; callId: string; label: string } | null>(null);
  const fn = useServerFn(fetchBotDoctor);
  const valid = !!filters.from && !!filters.to && filters.from <= filters.to;
  const q = useQuery({
    enabled: valid,
    queryKey: ["bot-doctor-campaign", filters],
    queryFn: () => fn({ data: filters }),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const set = (patch: Partial<BotDoctorInput>) => setFilters((f) => ({ ...f, ...patch }));
  const d = q.data;
  const high = d?.issues.filter((i) => i.priority === "High").length ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Bot doctor"
        purpose="Mistakes the bots make on calls, found by fixed rules on the call transcripts (no AI). KKB and DKB answered calls from the campaign data behind Results."
        sources={["raya"]}
        actions={q.isFetching && d ? <span className="text-xs text-muted-foreground" aria-live="polite">Updating…</span> : null}
      />

      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
        {[7, 14, 30].map((n) => {
          const r = lastDays(n);
          return (
            <Button key={n} size="sm" className="min-h-11 sm:min-h-0" aria-pressed={filters.from === r.from && filters.to === r.to} variant={filters.from === r.from && filters.to === r.to ? "default" : "outline"} onClick={() => set(r)}>
              Last {n} days
            </Button>
          );
        })}
        <label className="space-y-1 text-xs text-muted-foreground">From
          <input aria-label="From" type="date" className={cn(control, "block")} value={filters.from} max={filters.to} onChange={(e) => e.target.value && set({ from: e.target.value })} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">To
          <input aria-label="To" type="date" className={cn(control, "block")} value={filters.to} min={filters.from} onChange={(e) => e.target.value && set({ to: e.target.value })} />
        </label>
        <div className="space-y-1 text-xs text-muted-foreground">
          <span id="bd-city">City</span>
          <Select value={filters.state} onValueChange={(v) => set({ state: v as BotDoctorInput["state"] })}>
            <SelectTrigger aria-labelledby="bd-city" className={cn(control, "w-40")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Both cities</SelectItem>
              <SelectItem value="GZB">Ghaziabad</SelectItem>
              <SelectItem value="KA">Hubli-Dharwad</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1 text-xs text-muted-foreground">
          <span id="bd-program">Program</span>
          <Select value={filters.program} onValueChange={(v) => set({ program: v as BotDoctorInput["program"] })}>
            <SelectTrigger aria-labelledby="bd-program" className={cn(control, "w-44")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">KKB and DKB</SelectItem>
              <SelectItem value="kkb">KKB (job seekers)</SelectItem>
              <SelectItem value="dkb">DKB (employers)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {!valid ? (
        <p className="text-sm text-muted-foreground">Pick a valid date range: From must be on or before To.</p>
      ) : q.isError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-3">
            <span title={(q.error as Error).message}>Bot doctor could not load. Try again in a moment.</span>
            <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => q.refetch()}>Try again</Button>
          </AlertDescription>
        </Alert>
      ) : !d ? (
        <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-64" /></div>
      ) : (
        <>
          {d.capped ? (
            <Alert><AlertDescription>
              This range has more calls than one view reads, so these numbers come from the latest {fmtInt(d.fetched)} answered calls in it (up to {fmtInt(d.cap)}). Pick a shorter range to read every call.
            </AlertDescription></Alert>
          ) : null}

          <KpiStrip>
            <KpiTile label="Calls read" value={fmtInt(d.read)}
              info="Answered calls in this range whose transcript could be read. Calls without a stored transcript are skipped."
              footnote={d.fetched > d.read ? `${fmtInt(d.fetched - d.read)} of ${fmtInt(d.fetched)} had no transcript` : `of ${fmtInt(d.fetched)} answered calls`} />
            <KpiTile label="Calls with a problem" value={d.read ? fmtPct(d.withIssue / d.read, 1) : "—"}
              info="Share of the calls read where at least one rule found a mistake. One call can have several problems."
              footnote={`${fmtInt(d.withIssue)} calls`} />
            <KpiTile label="Problems found" value={fmtInt(d.issues.length)}
              info="Different kinds of mistake found, such as a tool error or a line the bot repeats. Each is listed below with how many calls had it." />
            <KpiTile label="High priority" value={fmtInt(high)}
              info="Problems where the bot says a step worked after it failed, saves without the person's yes, reads out internal text, or gets consent wrong, hang-ups on 20% or more of calls, and any problem on 5% or more of calls (with 10+ calls). Fix these first." />
          </KpiStrip>

          <Section flush title="Problems" info="Each row is one kind of mistake. Click a row for what happens, why it matters, the fix, and example calls you can open."
            description="High priority first, then by how many calls had it.">
            {d.issues.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">{d.read ? "No rule found a problem on these calls." : "No answered calls with a transcript in this range."}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 font-medium">Problem</th>
                      <th className="px-4 py-2 font-medium">Priority</th>
                      <th className="hidden px-4 py-2 font-medium sm:table-cell">Type</th>
                      <th className="px-4 py-2 text-right font-medium"><span className="inline-flex items-center gap-1">Calls<InfoTip label="Calls">Calls with this problem, and their share of the calls read.</InfoTip></span></th>
                      <th className="hidden px-4 py-2 font-medium sm:table-cell">Most on</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.issues.map((i) => {
                      const isOpen = open === i.signature;
                      return (
                        <Fragment key={i.signature}>
                          <tr className="cursor-pointer border-t hover:bg-muted/30" onClick={() => setOpen(isOpen ? null : i.signature)}>
                            <td className="px-4 py-2">
                              {/* The row stays clickable for the mouse; the button is what keyboards and screen readers use. */}
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                onClick={(e) => { e.stopPropagation(); setOpen(isOpen ? null : i.signature); }}
                                className="flex min-h-11 w-full items-start gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
                              >
                                {isOpen ? <ChevronDown className="mt-0.5 size-4 shrink-0" aria-hidden /> : <ChevronRight className="mt-0.5 size-4 shrink-0" aria-hidden />}
                                <span><span className="mr-2 font-mono text-xs text-muted-foreground">{i.id}</span>{i.title}</span>
                              </button>
                            </td>
                            <td className="px-4 py-2"><span className={cn("rounded border px-1.5 py-0.5 text-xs font-medium", PRIORITY_STYLE[i.priority])}>{i.priority}</span></td>
                            <td className="hidden px-4 py-2 text-muted-foreground sm:table-cell">{i.category}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{fmtInt(i.calls)} <span className="text-muted-foreground">({fmtPct(i.of ? i.calls / i.of : 0, 1)})</span></td>
                            <td className="hidden px-4 py-2 text-muted-foreground sm:table-cell">{i.bots[0]?.bot}</td>
                          </tr>
                          {isOpen ? (
                            <tr className="border-t bg-muted/20">
                              <td colSpan={5} className="space-y-3 px-4 py-3">
                                <div className="grid gap-3 md:grid-cols-3">
                                  {[["What happens", i.what], ["Why it matters", i.why], ["Fix", i.fix]].map(([h, t]) => t ? (
                                    <div key={h}><p className="text-xs font-medium text-muted-foreground">{h}</p><p className="mt-0.5">{t}</p></div>
                                  ) : null)}
                                </div>
                                <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
                                  <span>By bot: {i.bots.map((b) => `${b.bot} ${fmtInt(b.calls)}`).join(", ")}</span>
                                  <span>By day: {i.days.map((x) => `${x.day.slice(5)} ${x.calls}`).join(", ")}</span>
                                </div>
                                <div>
                                  <p className="mb-1 text-xs font-medium text-muted-foreground">Example calls</p>
                                  <div className="flex flex-wrap gap-2">
                                    {i.examples.map((e) => (
                                      <Button key={e.callId} size="sm" variant="outline" onClick={() => setCall({ program: e.program as "kkb" | "dkb", callId: e.callId, label: `${i.id} · ${i.title}` })}>
                                        Open call {e.callId.slice(-6)}
                                      </Button>
                                    ))}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section flush title="By bot" info="A bot is one program, city and language. Share = calls read with at least one problem.">
            {d.bots.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">No calls read.</p>
            ) : (
              <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr><th className="px-4 py-2 font-medium">Bot</th><th className="px-4 py-2 text-right font-medium">Calls read</th><th className="px-4 py-2 text-right font-medium">With a problem</th><th className="px-4 py-2 text-right font-medium">Share</th></tr>
                </thead>
                <tbody>
                  {d.bots.map((b) => (
                    <tr key={b.bot} className="border-t">
                      <td className="px-4 py-2">{b.bot}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{fmtInt(b.read)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{fmtInt(b.withIssue)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{fmtPct(b.read ? b.withIssue / b.read : 0, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </Section>
        </>
      )}

      <CallDrawer program={call?.program ?? "kkb"} callId={call?.callId ?? null} label={call?.label} open={!!call} onOpenChange={(o) => { if (!o) setCall(null); }} />
    </div>
  );
}

