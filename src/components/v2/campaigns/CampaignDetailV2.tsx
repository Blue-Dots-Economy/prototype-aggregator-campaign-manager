import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft } from "lucide-react";
import { useProgram } from "@/programs/context";
import { PageHeader } from "@/components/explain/PageHeader";
import { TermInfo } from "@/components/explain/TermInfo";
import { Stat } from "@/components/v2/Stat";
import { Panel } from "@/components/Panel";
import { ErrorState, LoadingState } from "@/components/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { humanizeCampaignType } from "@/lib/campaign-name";
import { periodRange } from "@/lib/period";
import { fetchCampaignDropCauses, fetchDkbCampaignCauses } from "@/lib/snapshot.functions";
import { fetchCampaignTable } from "@/lib/v2/campaigns-data.functions";
import { CAMPAIGN_TERMS } from "@/lib/v2/campaigns-terms";
import { CITY_NAME, answerRate, outcomeRate, previousSameType, rate, sameDayOtherCity, type CampaignAgg, type Totals } from "@/lib/v2/campaigns-model";
import { cn } from "@/lib/utils";

const num = (v: number) => v.toLocaleString("en-IN");
const pct = (r: number | null) => (r === null ? "-" : `${(r * 100).toFixed(1)}%`);
const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const thin = (n: number) => (n < 30 ? ` thin (n=${n})` : "");

export function CampaignDetailV2({ campaign, date }: { campaign: string; date: string | undefined }) {
  const { programId } = useProgram();
  // Without a date, look at the 30 days up to today and take the latest day of this campaign.
  const to = date ?? periodRange("today", new Date()).to;
  const tableFn = useServerFn(fetchCampaignTable);
  const query = useQuery({
    queryKey: ["v2-campaign-table", programId, to, to, "all"],
    queryFn: () => tableFn({ data: { program: programId, from: to, to } }),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const back = <Link to="/campaigns" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> All campaigns</Link>;

  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState title="Campaign could not load" message={query.error.message} onRetry={() => void query.refetch()} />;
  const list = query.data.campaigns;
  const current = list.filter((c) => c.type === campaign && (date ? c.date === date : true)).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!current) {
    return (
      <div className="space-y-4">
        {back}
        <Panel title={humanizeCampaignType(campaign)}><p className="text-sm text-muted-foreground">The call sheet has no rows for this campaign{date ? ` on ${shortDate(date)}` : " in the last 30 days"}.</p></Panel>
      </div>
    );
  }
  const prev = previousSameType(list, current);
  const other = sameDayOtherCity(list, current);
  const outcomeTerm = programId === "kkb" ? CAMPAIGN_TERMS.applied : CAMPAIGN_TERMS.checked;

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        {back}
        <PageHeader
          title={humanizeCampaignType(current.type)}
          purpose="What happened on this campaign day, where it broke, and how it compares."
          sources={["snapshot"]}
          asOf={`Campaign date ${shortDate(current.date)} · ${current.city ? CITY_NAME[current.city] : "Both cities"}`}
        />
      </div>

      <section aria-labelledby="happened" className="space-y-3">
        <h2 id="happened" className="text-base font-semibold">1. What happened</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Uploaded" value={current.uploaded} previous={prev?.uploaded} kind="count" source="snapshot" />
          <Stat label="Dialled" value={current.dialled} previous={prev?.dialled} kind="count" source="snapshot" />
          <Stat label="Answer rate" value={answerRate(current)} previous={prev ? answerRate(prev) : undefined} kind="rate" n={current.dialled} source="snapshot" />
          <Stat label={`${outcomeTerm.label} rate`} value={outcomeRate(current)} previous={prev ? outcomeRate(prev) : undefined} kind="rate" n={current.answered} source="snapshot" />
        </div>
        <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center">{num(current.answered)} answered<TermInfo term={CAMPAIGN_TERMS.answered} /></span>
          <span className="inline-flex items-center">{num(current.outcome)} {outcomeTerm.label.toLowerCase()}<TermInfo term={outcomeTerm} /></span>
          {current.voicemail > 0 && <span>{num(current.voicemail)} voicemail, not counted as answered</span>}
          {programId === "kkb" && current.failed > 0 && <span>{num(current.failed)} tried to apply but it failed</span>}
          <span>{prev ? `Changes are against ${humanizeCampaignType(prev.type)} on ${shortDate(prev.date)}.` : "No earlier campaign of this type in the 30 days before, so no change is shown."}</span>
        </p>
      </section>

      <section aria-labelledby="broke" className="space-y-3">
        <h2 id="broke" className="text-base font-semibold">2. Where it broke</h2>
        <div className="grid gap-4 xl:grid-cols-3">
          <Hours c={current} />
          <DropPoints program={programId} c={current} />
          <Reasons c={current} label={outcomeTerm.label.toLowerCase()} />
        </div>
      </section>

      <section aria-labelledby="compared" className="space-y-3">
        <h2 id="compared" className="text-base font-semibold">3. Compared with what</h2>
        <Compare current={current} prev={prev} other={other} outcomeLabel={outcomeTerm.label} />
      </section>
    </div>
  );
}

function Hours({ c }: { c: CampaignAgg }) {
  const max = Math.max(1, ...c.hours.map((h) => h.dialled));
  return (
    <Panel title="Calling hours (IST)" description="Dialled rows by hour, with the share answered.">
      {c.hours.length === 0 ? <p className="text-sm text-muted-foreground">The call sheet has no call times for this campaign.</p> : (
        <ul className="space-y-1.5 text-xs">
          {c.hours.map((h) => (
            <li key={h.hour} className="grid grid-cols-[3rem_1fr_7rem] items-center gap-2 tabular-nums">
              <span>{String(h.hour).padStart(2, "0")}:00</span>
              <span className="h-2 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-brand" style={{ width: `${(h.dialled / max) * 100}%` }} /></span>
              <span className={cn("text-right", h.dialled < 30 && "text-muted-foreground")}>{pct(rate(h.answered, h.dialled))}{thin(h.dialled) || ` of ${num(h.dialled)}`}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function DropPoints({ program, c }: { program: "kkb" | "dkb"; c: CampaignAgg }) {
  const kkbFn = useServerFn(fetchCampaignDropCauses);
  const dkbFn = useServerFn(fetchDkbCampaignCauses);
  const query = useQuery({
    queryKey: ["v2-drop-points", program, c.type, c.date, c.city],
    queryFn: () => {
      const data = { campaign: c.type, state: c.city ?? "all", dateFrom: c.date, dateTo: c.date };
      return program === "kkb" ? kkbFn({ data }) : dkbFn({ data });
    },
    staleTime: 5 * 60_000,
  });
  const phases = (query.data?.phaseShare ?? []).filter((p) => p.campaignPct > 0).sort((a, b) => b.campaignPct - a.campaignPct);
  const n = query.data?.sampleCalls ?? 0;
  return (
    <Panel title="Drop points" term="drop-analysis" description={`Furthest call phase reached by answered calls that did not convert.${n ? ` n=${num(n)}${n < 30 ? ", thin" : ""}.` : ""}`}>
      {query.isPending ? <p className="text-sm text-muted-foreground">Loading...</p>
        : query.isError ? <p className="text-sm text-destructive">Drop points could not load: {query.error.message}</p>
        : phases.length === 0 ? <p className="text-sm text-muted-foreground">No drop phases recorded for this campaign.</p>
        : (
          <ul className="space-y-1.5 text-xs">
            {phases.map((p) => (
              <li key={p.phaseKey} className="flex items-center justify-between gap-2 tabular-nums"><span>{p.phaseLabel}</span><span>{Math.round(p.campaignPct)}%</span></li>
            ))}
          </ul>
        )}
    </Panel>
  );
}

function Reasons({ c, label }: { c: CampaignAgg; label: string }) {
  const total = c.reasons.reduce((s, r) => s + r.count, 0);
  return (
    <Panel title="Drop reasons" description={`Reason the bot wrote for answered calls with no ${label}. Most common first.`}>
      {c.reasons.length === 0 ? <p className="text-sm text-muted-foreground">The bot wrote no drop reasons for this campaign.</p> : (
        <ul className="space-y-1.5 text-xs">
          {c.reasons.map((r) => (
            <li key={r.reason} className="flex items-start justify-between gap-2 tabular-nums"><span className="min-w-0 break-words">{r.reason}</span><span className="shrink-0">{num(r.count)}</span></li>
          ))}
          <li className="text-muted-foreground">Top {c.reasons.length} reasons, {num(total)} calls{thin(total)}</li>
        </ul>
      )}
    </Panel>
  );
}

function Compare({ current, prev, other, outcomeLabel }: { current: CampaignAgg; prev: CampaignAgg | null; other: ReturnType<typeof sameDayOtherCity>; outcomeLabel: string }) {
  const cols: { label: string; t: Totals | null; empty: string }[] = [
    { label: "This campaign", t: current, empty: "" },
    { label: prev ? `Previous: ${humanizeCampaignType(prev.type)}, ${shortDate(prev.date)}` : "Previous same type", t: prev, empty: "None in the 30 days before" },
    { label: other ? `Same day, ${CITY_NAME[other.city]} (${other.campaigns} campaign${other.campaigns === 1 ? "" : "s"})` : "Same day, other city", t: other, empty: current.city ? "No campaign that day" : "This campaign covers both cities" },
  ];
  const cell = (t: Totals | null, empty: string, value: (t: Totals) => string, n?: (t: Totals) => number) =>
    t ? <span className={cn(n && n(t) < 30 && "text-muted-foreground")}>{value(t)}{n ? thin(n(t)) : ""}</span> : <span className="text-muted-foreground">{empty}</span>;
  const rows: { label: string; render: (t: Totals | null, empty: string) => ReactNode }[] = [
    { label: "Dialled (n)", render: (t, e) => cell(t, e, (x) => num(x.dialled)) },
    { label: "Answer rate", render: (t, e) => cell(t, e, (x) => pct(answerRate(x)), (x) => x.dialled) },
    { label: `${outcomeLabel} rate`, render: (t, e) => cell(t, e, (x) => pct(outcomeRate(x)), (x) => x.answered) },
  ];
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead />
            {cols.map((c) => <TableHead key={c.label} className="text-right">{c.label}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.label}>
              <TableCell className="text-xs font-medium">{r.label}</TableCell>
              {cols.map((c) => <TableCell key={c.label} className="text-right text-sm tabular-nums">{r.render(c.t, c.empty)}</TableCell>)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
