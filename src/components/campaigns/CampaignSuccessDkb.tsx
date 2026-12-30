import { useMemo } from "react";
import { Check, X, Minus } from "lucide-react";
import { useProgram } from "@/programs/context";
import {
  useProgramAggregates,
  useCampaignList,
  type OverviewFilters,
} from "@/programs/useProgramAggregates";
import type { DkbMetrics } from "@/components/metrics/program-overviews";
import { humanizeCampaignType } from "@/lib/campaign-name";
import { ErrorState } from "@/components/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { TermLabel } from "@/components/explain/TermLabel";
import { useExplain } from "@/components/explain/ExplainContext";

interface Props {
  campaign: string;
  language: string | null;
  region: string | null;
  campaignDate: string | null;
  filters?: Pick<OverviewFilters, "dateFrom" | "dateTo" | "channel">;
}


function outcomeRate(m: Partial<DkbMetrics> | undefined | null): number | null {
  if (!m) return null;
  const denom = m.companiesCalled ?? 0;
  if (denom <= 0) return null;
  return ((m.newJobsPosted ?? 0) + (m.jobsActive ?? 0)) / denom;
}

function score(m: Partial<DkbMetrics> | undefined | null): number | null {
  if (!m) return null;
  const total = m.totalCalls ?? 0;
  const answered = m.answeredCalls ?? 0;
  const companies = m.companiesCalled ?? 0;
  if (total <= 0 || companies <= 0) return null;
  const productive = m.productiveCalls ?? 0;
  const active = m.jobsActive ?? 0;
  const outcome = ((m.newJobsPosted ?? 0) + active) / companies;
  return (
    0.5 * outcome +
    0.2 * (productive / total) +
    0.2 * (active / companies) +
    0.1 * (answered / total)
  );
}

export function CampaignSuccessDkb({
  campaign,
  language,
  region,
  campaignDate,
  filters,
}: Props) {
  const explain = useExplain();
  const { config } = useProgram();
  const dateFrom = filters?.dateFrom ?? null;
  const dateTo = filters?.dateTo ?? null;
  const channel = filters?.channel ?? "all";

  // Read the campaign's own region: KA campaigns live in the KA project, which "all" may not include.
  const thisAgg = useProgramAggregates(config, {
    state: region ?? "all",
    dateFrom,
    dateTo,
    campaignType: "all",
    campaign,
    channel,
  });
  const baselineState = region ?? "all";
  const regionLabel = region ?? "program";
  // All-time region baseline (as ProgramAnalytics): a same-day baseline is often this campaign alone.
  const regionAgg = useProgramAggregates(config, {
    state: baselineState,
    dateFrom: null,
    dateTo: null,
    campaignType: "all",
    channel,
  });
  const list = useCampaignList(config, { channel });

  const prevEntry = useMemo(() => {
    const items = list.data ?? [];
    if (!campaignDate) return null;
    const sameType = items
      .filter((c) => c.campaignType === campaign && (c.region ?? null) === region && !!c.campaignDate)
      .slice()
      .sort((a, b) => (a.campaignDate ?? "").localeCompare(b.campaignDate ?? ""));
    const earlier = sameType.filter((c) => (c.campaignDate ?? "") < campaignDate);
    if (earlier.length === 0) return null;
    return earlier[earlier.length - 1];
  }, [list.data, campaign, region, campaignDate]);

  const prevAgg = useProgramAggregates(config, {
    state: prevEntry?.region ?? "all",
    dateFrom: prevEntry?.campaignDate ?? null,
    dateTo: prevEntry?.campaignDate ?? null,
    campaignType: "all",
    campaign: prevEntry?.campaignType ?? null,
    channel,
  }, !!prevEntry);


  const thisM = thisAgg.data?.metrics as Partial<DkbMetrics> | undefined;
  const regionM = regionAgg.data?.metrics as Partial<DkbMetrics> | undefined;
  const prevM = prevEntry ? (prevAgg.data?.metrics as Partial<DkbMetrics> | undefined) : undefined;

  if (list.isError) return <ErrorState title="Campaign comparison could not be loaded" message="The earlier-campaign list is unavailable. Retry before calculating this verdict." onRetry={() => void list.refetch()} />;
  // Never judge against a baseline that is still loading or failed to load.
  const baselines = prevEntry ? [thisAgg, regionAgg, prevAgg] : [thisAgg, regionAgg];
  if (baselines.some((q) => q.isError || q.data?.error)) return <ErrorState title="Campaign comparison could not be loaded" message="The baseline data is unavailable. Retry before calculating this verdict." onRetry={() => baselines.forEach((q) => void q.refetch())} />;
  if (list.isLoading || baselines.some((q) => q.isLoading)) return <Skeleton className="h-40 rounded-xl" />;
  if (!thisM || !thisM.totalCalls) return null;

  const thisScore = score(thisM);
  const regionScore = score(regionM);
  const prevScore = prevEntry ? score(prevM) : null;

  const thisOutcome = outcomeRate(thisM) ?? 0;
  const regionOutcome = outcomeRate(regionM) ?? 0;
  const newJobs = thisM.newJobsPosted ?? 0;
  const active = thisM.jobsActive ?? 0;
  const outcomeTotal = newJobs + active;

  const c1Applicable = prevEntry != null && prevScore != null;
  const c1Pass = c1Applicable && (thisScore ?? 0) > (prevScore ?? 0);
  const c2Applicable = regionScore != null && thisScore != null;
  const c2Pass = c2Applicable && (thisScore ?? 0) > (regionScore ?? 0);
  const c3Pass = thisOutcome >= regionOutcome && outcomeTotal >= 10;

  const passCount = (c1Pass ? 1 : 0) + (c2Pass ? 1 : 0) + (c3Pass ? 1 : 0);
  const applicableCount = (c1Applicable ? 1 : 0) + (c2Applicable ? 1 : 0) + 1;

  const yes = c3Pass && (c1Applicable ? c1Pass || c2Pass : c2Pass);

  const tone = yes
    ? "border-emerald-500/40 bg-emerald-500/5"
    : "border-rose-500/40 bg-rose-500/5";
  const verdictColor = yes
    ? "text-emerald-700 dark:text-emerald-300"
    : "text-rose-700 dark:text-rose-300";

  const c1Detail = !c1Applicable
    ? "No earlier campaign to compare"
    : c1Pass
      ? `Beat the previous campaign (${humanizeCampaignType(prevEntry!.campaignType)})`
      : `Below the previous campaign (${humanizeCampaignType(prevEntry!.campaignType)})`;
  const c2Detail = !c2Applicable
    ? "No region baseline"
    : c2Pass
      ? `Above the ${regionLabel} average`
      : `Below the ${regionLabel} average`;
  const c3Detail = c3Pass
    ? `Significant outcome (${newJobs.toLocaleString("en-IN")} new jobs + ${active.toLocaleString("en-IN")} ${explain ? "still hiring" : "refreshed"})`
    : `${outcomeTotal < 10 ? "Too few results" : `Below the ${regionLabel} outcome rate`} (${newJobs.toLocaleString("en-IN")} new jobs + ${active.toLocaleString("en-IN")} ${explain ? "still hiring" : "refreshed"})`;

  return (
    <div className={`rounded-lg border ${tone} p-5`}>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">
        <TermLabel id="campaign-success" />
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className={`text-3xl font-semibold ${verdictColor}`}>
          {yes ? "Yes" : "No"}
        </span>
        <span className="text-sm text-muted-foreground">
          · {passCount} of {applicableCount} met
        </span>
      </div>
      <ul className="mt-4 space-y-2">
        <CriterionRow status={c1Applicable ? (c1Pass ? "pass" : "fail") : "na"} text={c1Detail} />
        <CriterionRow status={c2Applicable ? (c2Pass ? "pass" : "fail") : "na"} text={c2Detail} />
        <CriterionRow status={c3Pass ? "pass" : "fail"} text={c3Detail} />
      </ul>
    </div>
  );
}

function CriterionRow({
  status,
  text,
}: {
  status: "pass" | "fail" | "na";
  text: string;
}) {
  const Icon = status === "pass" ? Check : status === "fail" ? X : Minus;
  const color =
    status === "pass"
      ? "text-emerald-600 dark:text-emerald-400"
      : status === "fail"
        ? "text-rose-600 dark:text-rose-400"
        : "text-muted-foreground";
  return (
    <li className="flex items-start gap-2 text-sm">
      <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${color}`} />
      <span className="text-foreground">{text}</span>
    </li>
  );
}
