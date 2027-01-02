// The pilot's four People & Jobs tiles, in the Results look. Same numbers, metrics and lists as Headline.
import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { KpiStrip, KpiTile } from "@/components/results-home/KpiStrip";
import type { ArmCounts } from "@/lib/district-extras.model";
import type { Metric } from "@/lib/bluedots-records.model";
import { DEFINE, NumButton, type OpenNumber } from "./BluedotsSections";
import { deltaText } from "./bluedots-metrics";
import { toneOf } from "./pilot-people-jobs";

const fmt = (n: number) => n.toLocaleString("en-IN");

export function PilotTiles({ total, prev, days, unlinked, failed, onOpen }: { total?: ArmCounts; prev?: ArmCounts; days: number | null; unlinked?: ArmCounts; failed: boolean; onOpen?: OpenNumber }) {
  const s = total?.seekers, e = total?.employers, p = total?.posts;
  const num = (n: number | undefined, metric: Metric, title: string): ReactNode =>
    n === undefined ? (failed ? "—" : <Skeleton className="h-8 w-20" />) : <NumButton n={n} metric={metric} title={title} onOpen={onOpen} />;
  const delta = (cur: number | undefined, before: number | undefined) =>
    cur !== undefined && before !== undefined && days ? { deltaText: deltaText(cur, before, days), deltaTone: toneOf(cur, before) } : {};
  // Follow-ups in plain text: they open their lists, but they are not alarms.
  const link = (n: number, text: string, metric: Metric) => n > 0 && (onOpen
    ? <button type="button" onClick={() => onOpen(metric, `${text[0].toUpperCase()}${text.slice(1)}`, n)} className="min-h-11 text-left underline decoration-dotted underline-offset-4 hover:text-foreground md:min-h-0">{fmt(n)} {text}</button>
    : <span>{fmt(n)} {text}</span>);
  const noJob = e ? e.joined - e.withLiveJob : 0, noUsable = s ? s.signedUp - s.usable : 0;
  const uPeople = unlinked?.seekers.signedUp ?? 0, uMsmes = unlinked?.employers.joined ?? 0;
  return <div className="space-y-2">
    <KpiStrip>
      <KpiTile label="Job seekers joined" info={DEFINE.signedUp} value={num(s?.signedUp, "seekers", "Job seekers joined")} {...delta(s?.signedUp, prev?.seekers.signedUp)}
        footnote={s && <><NumButton n={s.applied} metric="applied" title="Applied" onOpen={onOpen} className="font-medium text-foreground" /> applied</>} />
      <KpiTile label="Joined and live now" info={DEFINE.live} value={num(s?.live, "live", "Joined and live now")} {...delta(s?.live, prev?.seekers.live)}
        footnote={s && <><span className="font-medium text-foreground tabular-nums">{fmt(s.usable)}</span> with a usable profile{s.live ? ` (${Math.round(s.usable / s.live * 100)}%)` : ""}</>} />
      <KpiTile label="MSMEs joined" info={DEFINE.joined} value={num(e?.joined, "msmes", "MSMEs joined")} {...delta(e?.joined, prev?.employers.joined)} />
      {/* No comparison on vacancies: posts that closed since cannot be counted, so a change would look too good. */}
      <KpiTile label="Vacancies" info={DEFINE.periodOpenings} value={num(p?.periodOpenings, "vacancies", "Vacancies")}
        footnote={p && <>in <NumButton n={p.periodLive} metric="posts" title="Job posts" onOpen={onOpen} className="font-medium text-foreground" /> job {p.periodLive === 1 ? "post" : "posts"}</>} />
    </KpiStrip>
    {total && <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {link(noJob, noJob === 1 ? "MSME has no live job" : "MSMEs have no live job", "noLiveJob")}
      {link(noUsable, noUsable === 1 ? "job seeker has no usable profile" : "job seekers have no usable profile", "noUsable")}
      <span><NumButton n={total.open.livePeople} metric="openProfiles" title="All live job seekers today" onOpen={onOpen} className="font-medium text-foreground" /> live job {total.open.livePeople === 1 ? "seeker" : "seekers"} today in all · <NumButton n={total.posts.openings} metric="openPosts" title="Vacancies open today" onOpen={onOpen} className="font-medium text-foreground" /> {total.posts.openings === 1 ? "vacancy" : "vacancies"} open today</span>
    </div>}
    {(uPeople > 0 || uMsmes > 0) && <p className="text-xs text-muted-foreground">Includes {[uPeople > 0 && `${fmt(uPeople)} ${uPeople === 1 ? "person" : "people"}`, uMsmes > 0 && `${fmt(uMsmes)} ${uMsmes === 1 ? "MSME" : "MSMEs"}`].filter(Boolean).join(" and ")} with no coordinator on record.</p>}
  </div>;
}
