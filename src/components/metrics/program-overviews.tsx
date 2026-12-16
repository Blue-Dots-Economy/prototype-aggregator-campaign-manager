import { useState } from "react";
import { cn } from "@/lib/utils";
import { Info } from "lucide-react";
import { MetricSection, SplitBar } from "@/components/metrics/primitives";
import { MetricCard } from "@/components/metrics/MetricCard";
import { TermLabel } from "@/components/explain/TermLabel";
import { useExplain } from "@/components/explain/ExplainContext";
import { signedPct, stepText } from "@/components/metrics/funnel-step";
import { VerticalFunnel, type VerticalFunnelStage, type FunnelColor } from "@/components/metrics/VerticalFunnel";

export interface DailyPoint {
  day: string;
  rows: number;
  answered: number;
  engaged: number;
  converted: number;
  new_jobs: number;
  high_intent: number;
}

const safeDiv = (n: number, d: number) => (d > 0 ? n / d : 0);
const series = <T,>(arr: T[] | undefined, fn: (p: T) => number): number[] =>
  (arr ?? []).map(fn).filter((v) => Number.isFinite(v));

export interface KkbMetrics {
  totalCalls: number;
  answeredCalls: number;
  unansweredCalls: number;
  productiveCalls: number;
  avgDuration: number;
  engagedCalls: number;
  jobsShownCalls: number;
  highIntentCalls: number;
  applicationsSubmitted: number;
  applicationsBlocked: number;
  applicationsTotal: number;
  hasInterviewData: boolean;
  interviewCount: number;
  seekers: number;
  answeredSeekers: number;
  triedSeekers: number;
  appliedSeekers: number;
  failedSeekers: number;
  didNotApply: number;
  totalApplications: number;
  engagedSeekers: number;
  jobsShownSeekers: number;
  highIntentSeekers: number;
  applicationsSeekers: number;
}

export interface DkbProviderFunnelStage {
  key: string;
  label: string;
  providers: number;
  openings: number;
  calls: number;
}

export interface DkbMetrics {
  totalCalls: number;
  answeredCalls: number;
  unansweredCalls: number;
  productiveCalls: number;
  avgDuration: number;
  totalOpenings: number;
  activeOpenings: number;
  closedOpenings: number;
  unresolvedOpenings: number;
  newOpenings: number;
  companiesCalled: number;
  jobsActive: number;
  jobsClosed: number;
  companiesUnresolved: number;
  newJobsDiscussed: number;
  newJobsPosted: number;
  providerFunnel?: DkbProviderFunnelStage[];
}

// Helper: pull a numeric metric from a previous-period metrics object (may be undefined).
function prev<T extends object>(prev: T | undefined, key: keyof T): number | null {
  if (!prev) return null;
  const v = prev[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export interface CallOutcomeCount {
  outcome: string;
  n: number;
}

const isNotDialled = (outcome: string) => {
  const o = outcome.trim().toLowerCase();
  return o === "pending" || o.startsWith("not dialled");
};

const nfIN = new Intl.NumberFormat("en-IN");

function OutcomeCard({ outcome, n, pct, muted }: { outcome: string; n: number; pct: number; muted?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-3",
        muted ? "border-amber-500/40 bg-amber-500/5" : "border-border",
      )}
    >
      <p className="truncate text-[11px] font-medium text-muted-foreground" title={outcome}>
        {outcome}
      </p>
      <p className={cn("mt-1 text-lg font-semibold tabular-nums", muted ? "text-amber-600 dark:text-amber-400" : "text-foreground")}>
        {nfIN.format(n)}
      </p>
      <p className="text-[11px] text-muted-foreground tabular-nums">{pct.toFixed(1)}% of all rows</p>
    </div>
  );
}

function CallOutcomeBreakdown({ outcomes }: { outcomes: CallOutcomeCount[] }) {
  if (!outcomes.length) return null;
  const total = outcomes.reduce((s, o) => s + o.n, 0);
  const pctOf = (n: number) => (total > 0 ? (n / total) * 100 : 0);
  const sorted = [...outcomes].sort((a, b) => b.n - a.n);
  const dialled = sorted.filter((o) => !isNotDialled(o.outcome));
  const skipped = sorted.filter((o) => isNotDialled(o.outcome));

  return (
    <div className="mt-6 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground"><TermLabel id="call-outcomes" /></h3>
        <p className="text-[11px] text-muted-foreground">
          {nfIN.format(total)} rows in the batch · grouped by outcome
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {dialled.map((o) => (
          <OutcomeCard key={o.outcome} outcome={o.outcome} n={o.n} pct={pctOf(o.n)} />
        ))}
      </div>
      {skipped.length > 0 && (
        <div className="space-y-2 border-t border-border pt-4">
          <div>
            <h4 className="text-xs font-semibold text-muted-foreground">Not dialled</h4>
            <p className="text-[11px] text-muted-foreground">Excluded from Calls made</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {skipped.map((o) => (
              <OutcomeCard key={o.outcome} outcome={o.outcome} n={o.n} pct={pctOf(o.n)} muted />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function KkbOverviewMetrics({
  m,
  previous,
  perDay,
  comparisonLabel,
  onFunnelStageClick,
  stageDurations,
  callOutcomes,
}: {
  m: KkbMetrics;
  previous?: KkbMetrics;
  perDay?: DailyPoint[];
  comparisonLabel?: string;
  onFunnelStageClick?: (key: string, action: "copy" | "review") => void;
  stageDurations?: Record<string, number>;
  callOutcomes?: CallOutcomeCount[];
}) {
  const explain = useExplain();
  const appRate = m.answeredSeekers > 0 ? (m.appliedSeekers / m.answeredSeekers) * 100 : 0;
  const productivePct = m.totalCalls > 0 ? (m.productiveCalls / m.totalCalls) * 100 : 0;
  const prevAppRate =
    previous && previous.answeredSeekers > 0
      ? (previous.appliedSeekers / previous.answeredSeekers) * 100
      : null;
  const prevProductivePct =
    previous && previous.totalCalls > 0
      ? (previous.productiveCalls / previous.totalCalls) * 100
      : null;

  const [view, setView] = useState<"hybrid" | "calls" | "seekers">("hybrid");
  const callsByStage: Record<string, number> = {
    calls: m.totalCalls, picked: m.answeredCalls, engaged: m.engagedCalls,
    jobs: m.jobsShownCalls, intent: m.highIntentCalls, apps: m.applicationsTotal,
  };
  const seekersByStage: Record<string, number> = {
    calls: m.seekers, picked: m.answeredSeekers, engaged: m.engagedSeekers,
    jobs: m.jobsShownSeekers, intent: m.highIntentSeekers, apps: m.applicationsSeekers,
  };
  const seekerStageKeys = new Set(["engaged", "jobs", "intent", "apps"]);
  const dimOf = (key: string): "calls" | "seekers" =>
    view === "calls" ? "calls" : view === "seekers" ? "seekers" : seekerStageKeys.has(key) ? "seekers" : "calls";
  const valOf = (key: string): number =>
    (dimOf(key) === "seekers" ? seekersByStage[key] : callsByStage[key]) ?? 0;
  const dropLabels: Record<string, string> = {
    calls: "no pickup", picked: "drop after pickup", engaged: "don't reach jobs",
    jobs: "reach high-intent", intent: "never apply",
  };
  const uploaded = (callOutcomes ?? []).reduce((s, o) => s + o.n, 0);
  const notDialled = (callOutcomes ?? []).filter((o) => {
    const x = o.outcome.trim().toLowerCase();
    return x === "pending" || x.startsWith("not dialled");
  }).reduce((s, o) => s + o.n, 0);
  const topExtraSub =
    uploaded > 0 && notDialled > 0
      ? `of ${uploaded.toLocaleString("en-IN")} uploaded · ${notDialled.toLocaleString("en-IN")} not dialled`
      : undefined;

  const stageDefs: Array<{ key: string; label: string; description: string; color: FunnelColor; extraSub?: string; term?: string }> = [
    { key: "calls", label: "Calls made", description: "All dialled attempts", color: "blue", extraSub: topExtraSub, term: "kkb-calls-made" },
    { key: "picked", label: "Picked up", description: "Seeker answered", color: "green", term: "kkb-picked-up" },
    { key: "engaged", label: "Engaged", description: explain ? "Bot marked the person as taking part" : "3+ real conversation turns", color: "green", term: "kkb-engaged" },
    { key: "jobs", label: "Jobs shown", description: "Bot presented openings", color: "amber", term: "kkb-jobs-shown" },
    { key: "intent", label: "High-Intent (≥5)", description: "Intent score ≥ 5", color: "coral", term: "kkb-high-intent" },
    { key: "apps", label: "Applications", description: `${(m.applicationsSubmitted ?? 0).toLocaleString()} submitted + ${(m.applicationsBlocked ?? 0).toLocaleString()} blocked`, color: "coral", term: "kkb-applications" },
  ];
  // Every percentage compares like with like: seeker stages against seekers, call stages against calls.
  const inDim = (dim: "calls" | "seekers", key: string) => (dim === "seekers" ? seekersByStage[key] : callsByStage[key]) ?? 0;
  const pctOf = (n: number, d: number) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : "-");
  const stages: VerticalFunnelStage[] = stageDefs.map((s, i) => {
    const value = valOf(s.key);
    const dim = dimOf(s.key);
    const next = stageDefs[i + 1];
    const dropAnn = next ? stepText(inDim(dimOf(next.key), s.key), valOf(next.key), dropLabels[s.key] ?? "drop") : undefined;
    const mixed = dim === "seekers";
    return {
      key: s.key, label: s.label, description: s.description, value, color: s.color, term: s.term,
      unit: dim === "seekers" ? "seekers" : undefined,
      // "" hides the arrow text rather than letting the funnel compare calls with seekers.
      nextAnnotation: next ? (dropAnn ?? "") : undefined,
      avgDurationSec: stageDurations?.[s.key],
      extraSub: s.extraSub,
      ...(mixed ? { sub: `${pctOf(value, m.seekers)} of ${m.seekers.toLocaleString("en-IN")} seekers called`, pickedShareBase: m.answeredSeekers } : {}),
    };
  });

  return (
    <div className="space-y-8">
      <MetricSection title="Outcome metrics" subtitle={<TermLabel id="funnel-steps">Funnel from calls made to applications</TermLabel>}>
        <div className="mb-4 inline-flex rounded-md border border-border bg-card p-0.5 text-xs">
          {([["hybrid", "Calls → Seekers"], ["calls", "Total calls"], ["seekers", "Unique seekers"]] as const).map(([v, label]) => (
            <button key={v} type="button" onClick={() => setView(v)}
              className={cn("px-3 py-1.5 rounded transition-colors", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {label}
            </button>
          ))}
        </div>
        <div className="grid items-stretch gap-4 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <VerticalFunnel stages={stages} fill pickedUpKey="picked" onStageClick={onFunnelStageClick} />
          </div>


          <div className="grid gap-3 lg:col-span-2 lg:grid-cols-1">
            <SplitBar answered={m.answeredCalls} unanswered={m.unansweredCalls} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <MetricCard
                term="productive-conversations"
                value={productivePct}
                format="percent"
                sub={previous ? undefined : `${m.productiveCalls.toLocaleString()} calls — answered + > 30s`}
                previous={prevProductivePct}
                comparisonLabel={comparisonLabel}
                trend={series(perDay, (p) => safeDiv(p.engaged, p.rows) * 100)}
              />
              <MetricCard
                term="kkb-high-intent"
                legacyLabel="High Intent Seekers"
                value={m.highIntentSeekers}
                sub={previous ? undefined : "Seekers with intent score ≥ 5"}
                previous={prev(previous, "highIntentSeekers")}
                comparisonLabel={comparisonLabel}
              />
              <MetricCard
                term="kkb-application-rate"
                value={appRate}
                format="percent"
                sub={previous ? undefined : "Applied / answered seekers"}
                previous={prevAppRate}
                comparisonLabel={comparisonLabel}
                trend={series(perDay, (p) => safeDiv(p.converted, p.answered) * 100)}
              />

            </div>
          </div>
        </div>
        {view === "calls" ? <CallOutcomeBreakdown outcomes={callOutcomes ?? []} /> : null}
      </MetricSection>
    </div>
  );
}

export function DkbOverviewMetrics({
  m,
  previous,
  perDay,
  comparisonLabel,
  onFunnelStageClick,
  stageDurations,
  pilot,
}: {
  pilot?: boolean;
  m: DkbMetrics;
  previous?: DkbMetrics;
  perDay?: DailyPoint[];
  comparisonLabel?: string;
  onFunnelStageClick?: (key: string, action: "copy" | "review") => void;
  stageDurations?: Record<string, number>;
}) {
  const explain = useExplain();
  const pickupPct = m.totalCalls > 0 ? (m.answeredCalls / m.totalCalls) * 100 : 0;
  const productiveDenom = m.totalCalls;
  const productivePct = productiveDenom > 0 ? (m.productiveCalls / productiveDenom) * 100 : 0;
  const prevProductivePct =
    previous && previous.totalCalls > 0
      ? (previous.productiveCalls / previous.totalCalls) * 100
      : null;
  const highIntentTotal = (perDay ?? []).reduce((sum, p) => sum + (p.high_intent ?? 0), 0);
  const prevHighIntent: number | null = null;

  const [dview, setDview] = useState<"providers" | "openings" | "calls">("providers");
  const funnelData = m.providerFunnel ?? [];
  const colors: FunnelColor[] = ["blue", "green", "green", "coral", "purple"];

  const primaryOf = (s: DkbProviderFunnelStage) => dview === "openings" ? s.openings : dview === "calls" ? s.calls : s.providers;
  const secondaryOf = (s: DkbProviderFunnelStage) => dview === "providers" ? s.openings : s.providers;
  const unitLabel = dview === "openings" ? "openings" : dview === "calls" ? "calls" : "providers";
  const secondaryLabel = dview === "providers" ? "openings" : "providers";
  // Glossary terms per provider-funnel stage key, for the view where the number matches the term.
  const dkbStageTerm: Record<typeof dview, Record<string, string>> = {
    providers: { called: "dkb-providers-called", active: "dkb-active-hiring", new_jobs: "dkb-new-jobs" },
    openings: { active: "dkb-active-openings", new_jobs: "dkb-new-openings" },
    calls: { called: "dkb-total-calls", picked: "dkb-answered" },
  };
  const funnelStages: VerticalFunnelStage[] = funnelData.map((s, i) => {
    const prevStage = i > 0 ? funnelData[i - 1] : undefined;
    const base = primaryOf(funnelData[0]);
    const ofBase = base > 0 ? (primaryOf(s) / base) * 100 : 0;
    const step = prevStage ? signedPct(primaryOf(prevStage), primaryOf(s)) : undefined;
    return {
      key: s.key, label: s.label, value: primaryOf(s), unit: unitLabel, term: dkbStageTerm[dview][s.key],
      secondaryValue: secondaryOf(s), secondaryLabel,
      color: colors[i] ?? "blue",
      sub: i === 0 ? `100% of called` : `${ofBase.toFixed(1)}% of called${step ? `  ·  ${step} step` : ""}`,
      avgDurationSec: stageDurations?.[s.key],
    };
  });

  return (
    <div className="space-y-8">
      <MetricSection
        title="Outcome metrics"
        subtitle="Provider funnel — Called → Picked up → Engaged → Actively hiring"
      >
        <div className="mb-4 inline-flex rounded-md border border-border bg-card p-0.5 text-xs">
          {([["providers", "Providers"], ["openings", "Openings"], ["calls", "Calls"]] as const).map(([v, label]) => (
            <button key={v} type="button" onClick={() => setDview(v)}
              className={cn("px-3 py-1.5 rounded transition-colors", dview === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {label}
            </button>
          ))}
        </div>
        <div className="grid items-stretch gap-4 lg:grid-cols-5">
          <div className="lg:col-span-3">
            {funnelStages.length > 0 ? (
              <VerticalFunnel stages={funnelStages} fill pickedUpKey="picked" onStageClick={onFunnelStageClick} />
            ) : (
              <div className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
                No provider data available for the current filters.
              </div>
            )}
          </div>

          <div className="grid gap-3 lg:col-span-2 lg:grid-cols-1">
            <SplitBar answered={m.answeredCalls} unanswered={m.unansweredCalls} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <MetricCard
                term="productive-conversations"
                value={productivePct}
                format="percent"
                sub={previous ? undefined : `${m.productiveCalls.toLocaleString()} calls — answered + > 30s`}
                previous={prevProductivePct}
                comparisonLabel={comparisonLabel}
                trend={series(perDay, (p) => safeDiv(p.engaged, p.rows) * 100)}
              />
              <MetricCard
                term="dkb-high-intent"
                legacyLabel="High intent providers"
                value={highIntentTotal}
                sub={previous ? undefined : "Intent score ≥ 5"}
                previous={prevHighIntent}
                comparisonLabel={comparisonLabel}
                trend={series(perDay, (p) => p.high_intent)}
              />

            </div>
          </div>
        </div>
      </MetricSection>

      {pilot ? (
        <MetricSection
          title="Active hiring"
          subtitle="From selected campaign calls · Companies = distinct providers · Openings = summed reported vacancies"
        >
          <p className="-mt-2 mb-3 flex items-start gap-1.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>These figures come from what providers told the bot on DKB campaign calls. They are not the Blue Dots listings and openings on My Blue Dots, which are read from the Blue Dots platform itself, so the numbers differ. Companies are distinct providers (by phone) across the selected calls.</span>
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              term="dkb-active-openings"
              label="Active openings"
              value={m.activeOpenings}
              sub="Sum of reported vacancies on calls marked active; repeat calls may count the same vacancies more than once"
              previous={prev(previous, "activeOpenings")}
              comparisonLabel={comparisonLabel}
            />
            <MetricCard
              term="dkb-active-hiring"
              label="Companies actively hiring"
              value={m.jobsActive}
              sub="Distinct providers that confirmed an active job · from campaign calls"
              previous={prev(previous, "jobsActive")}
              comparisonLabel={comparisonLabel}
            />
            <MetricCard
              term="dkb-new-jobs"
              label="Companies that posted new listings"
              value={m.newJobsPosted}
              sub="Distinct providers that posted a new listing during the call · counts companies, not listings"
              previous={prev(previous, "newJobsPosted")}
              comparisonLabel={comparisonLabel}
            />
            <MetricCard
              term="dkb-new-openings"
              label="New openings"
              value={m.newOpenings}
              sub="Openings (sum of vacancies) on those new listings · from campaign calls"
              previous={prev(previous, "newOpenings")}
              comparisonLabel={comparisonLabel}
            />
          </div>
        </MetricSection>
      ) : (
        <MetricSection
          title="Active hiring"
          subtitle="Vacancy-weighted (sum of num_vacancies_input)"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              term="dkb-active-openings"
              label="Active Openings"
              value={m.activeOpenings}
              sub="Vacancies currently hiring (post-campaign)"
              previous={prev(previous, "activeOpenings")}
              comparisonLabel={comparisonLabel}
            />
            <MetricCard
              term="dkb-active-hiring"
              label="Active Providers"
              value={m.jobsActive}
              sub="Companies actively hiring"
              previous={prev(previous, "jobsActive")}
              comparisonLabel={comparisonLabel}
            />
            <MetricCard
              term="dkb-new-jobs"
              value={m.newJobsPosted}
              sub="Companies that posted new roles"
              previous={prev(previous, "newJobsPosted")}
              comparisonLabel={comparisonLabel}
            />
            <MetricCard
              term="dkb-new-openings"
              label="New job openings"
              value={m.newOpenings}
              sub="New vacancies posted during calls"
              previous={prev(previous, "newOpenings")}
              comparisonLabel={comparisonLabel}
            />

          </div>
        </MetricSection>
      )}

      <MetricSection title="Call metrics" subtitle="Per call (raw rows)">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            term="dkb-total-calls"
            label="Total calls"
            value={m.totalCalls}
            sub={previous ? undefined : explain ? "All calls in the sheet" : "All dialled attempts"}
            previous={prev(previous, "totalCalls")}
            comparisonLabel={comparisonLabel}
            trend={series(perDay, (p) => p.rows)}
          />
          <MetricCard
            term="dkb-answered"
            label="Answered"
            value={m.answeredCalls}
            sub={previous ? `${pickupPct.toFixed(1)}% pickup` : `${pickupPct.toFixed(1)}% pickup rate`}
            previous={prev(previous, "answeredCalls")}
            comparisonLabel={comparisonLabel}
            trend={series(perDay, (p) => p.answered)}
          />
          <MetricCard
            label="Unanswered"
            value={m.unansweredCalls}
            sub={previous ? undefined : "No pickup"}
            previous={prev(previous, "unansweredCalls")}
            comparisonLabel={comparisonLabel}
          />
          <MetricCard
            term="productive-conversations"
            value={productivePct}
            format="percent"
            sub={previous ? undefined : `${m.productiveCalls.toLocaleString()} calls — answered + > 30s`}
            previous={prevProductivePct}
            comparisonLabel={comparisonLabel}
            trend={series(perDay, (p) => safeDiv(p.engaged, p.rows) * 100)}
          />
          <MetricCard
            term="avg-call-duration"
            value={`${m.avgDuration.toFixed(1)} sec`}
            sub={previous ? undefined : "Answered calls only"}
            previous={prev(previous, "avgDuration")}
            comparisonLabel={comparisonLabel}
          />
        </div>
      </MetricSection>
    </div>
  );
}
