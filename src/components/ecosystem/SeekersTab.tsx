import { MetricCard } from "@/components/metrics/MetricCard";
import type { JobPost } from "./mockData";
import { GapTable } from "./GapTable";
import { legacyCardExtras } from "./ecosystemHelpers";
import { useExplain } from "@/components/explain/ExplainContext";

export function SeekersTab({
  jobs,
  counts,
}: {
  jobs: JobPost[];
  counts: { profiles: number; accounts: number; orgs: number };
}) {
  const explain = useExplain();
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard
          term="eco-seekers"
          label="Total Profiles"
          value={counts.profiles}
          {...legacyCardExtras(explain, counts.profiles, 0.86, "seeker profiles created")}
        />
        <MetricCard
          term="eco-accounts"
          label="Total Accounts"
          value={counts.accounts}
          {...legacyCardExtras(explain, counts.accounts, 0.9, "unique user accounts")}
        />
        <MetricCard
          term="eco-orgs"
          label="Total Orgs"
          value={counts.orgs}
          {...legacyCardExtras(explain, counts.orgs, 0.83, "affiliated institutions")}
        />
      </div>
      <GapTable jobs={jobs} />
    </div>
  );
}
