import { MetricCard } from "@/components/metrics/MetricCard";
import type { JobPost } from "./mockData";
import { GapTable } from "./GapTable";

export function SeekersTab({
  jobs,
  counts,
}: {
  jobs: JobPost[];
  counts: { profiles: number; accounts: number; orgs: number };
}) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard
          term="eco-seekers"
          label="Total Profiles"
          value={counts.profiles}
        />
        <MetricCard
          term="eco-accounts"
          label="Total Accounts"
          value={counts.accounts}
        />
        <MetricCard
          term="eco-orgs"
          label="Total Orgs"
          value={counts.orgs}
        />
      </div>
      <GapTable jobs={jobs} />
    </div>
  );
}
