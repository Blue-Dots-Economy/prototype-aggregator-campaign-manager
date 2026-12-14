import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { PageHeader } from "@/components/explain/PageHeader";
import { ErrorState } from "@/components/EmptyState";
import { Panel } from "@/components/Panel";
import { Skeleton } from "@/components/ui/skeleton";
import { PeriodBar } from "@/components/v2/PeriodBar";
import { BotIssues } from "@/components/v2/bots/BotIssues";
import { BotReport } from "@/components/v2/bots/BotReport";
import { useBots, useCalls, useIssues } from "@/components/v2/home/queries";
import { periodRange, type PeriodKey } from "@/lib/period";
import { agentCity } from "@/lib/results-cities";
import { cityByCode } from "@/lib/v2/city-rollup";
import { periodSearch } from "@/lib/v2/home-period";

export const Route = createFileRoute("/bots_/$bot")({
  validateSearch: periodSearch,
  head: () => ({ meta: [
    { title: "Bot | Blue Dots Dashboard" },
    { name: "description", content: "One bot: its own funnel, where people drop and what to fix." },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: BotPage,
});

function BotPage() {
  const { bot: agentId } = Route.useParams();
  const { period = "yesterday" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const range = useMemo(() => periodRange(period, new Date()), [period]);
  const setPeriod = (k: PeriodKey) => navigate({ to: ".", search: { period: k }, replace: true });
  const bots = useBots();
  const bot = bots.data?.find((b) => b.agent_id === agentId);
  const { overview, calls } = useCalls({ from: range.from, to: range.to, agentId }, !!bot);
  const issues = useIssues();

  if (bots.isError) return <ErrorState title="Bots could not load" message={bots.error.message} onRetry={() => void bots.refetch()} />;
  if (!bots.data) return <Skeleton className="h-64" />;
  if (!bot) return <div className="rounded-md border p-6 text-sm">Unknown or retired bot. <Link to="/bots" className="underline">See every live bot</Link>.</div>;
  const program = bot.program as "kkb" | "dkb";
  const city = cityByCode(agentCity(bot));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title={bot.name}
        purpose={program === "kkb" ? "Is the job seeker script working: answered calls through to applications, where people leave, what to fix." : "Is the employer script working: answered calls through to a job posted, where people leave, what to fix."}
        sources={["raya"]}
        asOf={`${program.toUpperCase()} · ${city?.label ?? "city not known"} · ${range.label}: ${range.from === range.to ? range.from : `${range.from} to ${range.to}`} (IST)`}
        actions={<Link to="/bots" className="text-sm text-brand hover:underline">All bots</Link>}
        toolbar={<PeriodBar value={period} onChange={setPeriod} />}
      />
      {overview.isError ? <ErrorState title="Calls could not load" message={overview.error.message} onRetry={() => void overview.refetch()} />
        : calls.isError ? <ErrorState title="Calls could not load" message={calls.error.message} onRetry={() => void calls.refetch()} />
        : !overview.data || !calls.data ? <Skeleton className="h-96" />
        : overview.data.kpis.calls === 0 ? <Panel><p className="text-sm text-muted-foreground">Raya has no calls for this bot in this period. Try a longer period.</p></Panel>
        : <BotReport program={program} overview={overview.data} calls={calls.data} />}
      <Panel title="Open Bot Doctor issues" description="Fixed-rule findings from the last 7 days, with fix status." term="bd-open-high">
        {issues.isError ? <p className="text-sm text-muted-foreground">Bot Doctor issues could not load.</p> : !issues.data ? <Skeleton className="h-20" /> : <BotIssues agent={bot.name} issues={issues.data.issues} />}
      </Panel>
    </div>
  );
}

