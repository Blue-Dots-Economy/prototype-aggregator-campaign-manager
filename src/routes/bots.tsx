import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { PageHeader } from "@/components/explain/PageHeader";
import { ErrorState } from "@/components/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { PeriodBar } from "@/components/v2/PeriodBar";
import { useBots, useCalls, useIssues, voicemailByAgent } from "@/components/v2/home/queries";
import { periodRange, type PeriodKey } from "@/lib/period";
import { agentCity } from "@/lib/results-cities";
import { answeredCalls, rateLabel } from "@/lib/v2/bots-funnel";
import { cityByCode } from "@/lib/v2/city-rollup";
import { periodSearch } from "@/lib/v2/home-period";

export const Route = createFileRoute("/bots")({
  validateSearch: periodSearch,
  head: () => ({ meta: [
    { title: "Bots | Blue Dots Dashboard" },
    { name: "description", content: "Every live bot, judged on its own outcome." },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: BotsPage,
});

const num = (n: number) => n.toLocaleString("en-IN");
const PROGRAMS = [
  { id: "kkb", title: "KKB, job seekers", outcome: "Applied", judged: "Judged on applications" },
  { id: "dkb", title: "DKB, employers", outcome: "New job posted", judged: "Judged on jobs checked and new jobs posted" },
] as const;

function BotsPage() {
  const { period = "yesterday" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const range = useMemo(() => periodRange(period, new Date()), [period]);
  const setPeriod = (k: PeriodKey) => navigate({ to: ".", search: { period: k }, replace: true });
  const bots = useBots();
  const { overview, calls } = useCalls({ from: range.from, to: range.to });
  const issues = useIssues();
  const voicemail = voicemailByAgent(calls.data?.now.agents);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Bots"
        purpose="Every live bot and how it did on its own job. Open one to see its funnel, where people drop and what to fix."
        sources={["raya"]}
        asOf={`${range.label}: ${range.from === range.to ? range.from : `${range.from} to ${range.to}`} (IST) · retired bots hidden`}
        toolbar={<PeriodBar value={period} onChange={setPeriod} />}
      />
      {bots.isError ? <ErrorState title="Bots could not load" message={bots.error.message} onRetry={() => void bots.refetch()} />
        : !bots.data ? <Skeleton className="h-48" />
        : bots.data.length === 0 ? <p className="text-sm text-muted-foreground">No bots are registered. Add them in Settings.</p>
        : PROGRAMS.map((p) => {
          const list = bots.data.filter((b) => b.program === p.id);
          if (!list.length) return null;
          return (
            <section key={p.id} aria-labelledby={`p-${p.id}`} className="space-y-2">
              <div>
                <h2 id={`p-${p.id}`} className="text-base font-semibold">{p.title}</h2>
                <p className="text-xs text-muted-foreground">{p.judged}</p>
              </div>
              <ul className="divide-y rounded-xl border bg-card">
                {list.map((b) => {
                  const a = overview.data?.agents.find((x) => x.agent_id === b.agent_id);
                  const ans = a ? answeredCalls(a.connected, voicemail[a.agent_id] ?? 0) : 0;
                  const open = (issues.data?.issues ?? []).filter((i) => i.agent === b.name && i.open === "Open" && i.status !== "Expected").length;
                  const ready = !!overview.data && !!calls.data;
                  return (
                    <li key={b.agent_id}>
                      <Link to="/bots/$bot" params={{ bot: b.agent_id }} className="group flex items-center gap-3 px-4 py-3 hover:bg-muted/50 focus-visible:bg-muted/50">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{b.name}<span className="ml-2 text-xs font-normal text-muted-foreground">{cityByCode(agentCity(b))?.label ?? "City not known"}</span></p>
                          <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
                            <div><dt className="text-muted-foreground">Calls</dt><dd className="tabular-nums">{ready ? num(a?.calls ?? 0) : "..."}</dd></div>
                            <div><dt className="text-muted-foreground">Answered</dt><dd className="tabular-nums">{ready && a?.calls ? rateLabel(ans, a.calls) : "none"}</dd></div>
                            <div><dt className="text-muted-foreground">{p.outcome}</dt><dd className="tabular-nums">{ready && a && ans ? `${num(a.counts[p.outcome] ?? 0)}, ${rateLabel(a.counts[p.outcome] ?? 0, ans)}` : "none"}</dd></div>
                            <div><dt className="text-muted-foreground">Open issues</dt><dd className="tabular-nums">{issues.data ? num(open) : "..."}</dd></div>
                          </dl>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      {overview.isError && <p className="text-xs text-muted-foreground">{`Call numbers could not load: ${overview.error.message}`}</p>}
      <p className="text-xs text-muted-foreground">KKB inbound lines (inbound_gzb_hindi, inbound_hubli_kannada) come from the sheet Inbound tab, not Raya, so they are not listed here.</p>
    </div>
  );
}
