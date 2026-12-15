import { Stat } from "@/components/v2/Stat";
import type { RegistryBrief } from "@/lib/v2/home-registry";

type R = RegistryBrief["cities"]["UP"];
const num = (n: number) => n.toLocaleString("en-IN");

/** Live seekers, live jobs and applications for one city; drafts on their own line. */
export function CityRegistry({ label, mine, other }: { label: string; mine: R; other?: { label: string; r: R } }) {
  if (!mine.ok) return <p className="text-sm text-muted-foreground">{mine.error}.</p>;
  const c = mine.counts;
  const o = other?.r.ok ? other.r.counts : null;
  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Live seekers" value={c.liveSeekers} previous={c.liveSeekersPrev} kind="count" n={c.liveSeekers} source="mastersheet" />
        <Stat label="Live jobs" value={c.liveJobs} previous={c.liveJobsPrev} kind="count" n={c.liveJobs} source="mastersheet" />
        <Stat label={`Applications, ${label.toLowerCase()}`} value={c.applications} previous={c.applicationsPrev} kind="count" n={c.applications} source="mastersheet" />
      </div>
      <p className="text-xs text-muted-foreground">{`Pipeline, not counted above: ${num(c.draftSeekers)} draft seeker profiles and ${num(c.draftJobs)} draft jobs. Counts cover the whole registry instance, out-of-region seekers included (see Not available yet). The change on live counts is the profiles and jobs live today that were created this period.`}</p>
      {other && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {o ? `${other.label}: ${num(o.liveSeekers)} live seekers, ${num(o.liveJobs)} live jobs, ${num(o.applications)} applications, ${num(o.draftSeekers)} draft seekers.` : `${other.label}: registry could not be read.`}
        </p>
      )}
    </div>
  );
}
