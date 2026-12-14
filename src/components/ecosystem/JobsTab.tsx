import { useMemo, useState } from "react";
import { MetricCard } from "@/components/metrics/MetricCard";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import type { Application, JobPost } from "./mockData";
import { GapTable } from "./GapTable";
import { ApplicationsDrilldown } from "./ApplicationsDrilldown";
import { APP_AGE_LABEL, appAgeBucket, legacyCardExtras } from "./ecosystemHelpers";
import { useExplain } from "@/components/explain/ExplainContext";

export function JobsTab({
  jobs,
  applications,
  totalSeekers,
  totalApplications,
}: {
  jobs: JobPost[];
  applications: Application[];
  totalSeekers: number;
  totalApplications?: number;
}) {
  const applicationsCount = totalApplications ?? applications.length;
  const open = useMemo(() => jobs.filter((j) => j.status === "open"), [jobs]);
  const providers = useMemo(() => new Set(open.map((j) => j.posted_by)).size, [open]);
  const openings = useMemo(() => open.reduce((s, j) => s + j.current_openings, 0), [open]);

  const ageCounts = useMemo(() => {
    const c = { week: 0, month: 0, older: 0 };
    for (const a of applications) c[appAgeBucket(a.applied_date)]++;
    return c;
  }, [applications]);

  const [drillOpen, setDrillOpen] = useState(false);
  const explain = useExplain();

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          term="eco-providers"
          label="Total Job Providers"
          value={providers}
          {...legacyCardExtras(explain, providers, 0.88, "unique companies posting")}
        />
        <MetricCard
          term="eco-openings"
          legacyLabel="Job Openings"
          value={openings}
          {...legacyCardExtras(explain, openings, 0.82, "open positions across roles")}
        />

        <HoverCard openDelay={150} closeDelay={100}>
          <HoverCardTrigger asChild>
            <button
              type="button"
              onClick={() => setDrillOpen(true)}
              className="text-left rounded-xl cursor-pointer transition-shadow hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              aria-label="Open applications breakdown"
            >
              <MetricCard
                term="eco-applications"
                legacyLabel="Total Applications"
                value={applicationsCount}
                {...legacyCardExtras(explain, applicationsCount, 0.91, "applications received")}
              />
            </button>
          </HoverCardTrigger>
          <HoverCardContent className="w-64" align="start">
            <p className="text-sm font-medium">Applications by age</p>
            <div className="mt-3 space-y-2">
              {(["week", "month", "older"] as const).map((k) => (
                <div key={k} className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{APP_AGE_LABEL[k]}</span>
                  <span className="font-medium tabular-nums">{ageCounts[k]}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Click card to see all applications.</p>
          </HoverCardContent>
        </HoverCard>

        <MetricCard
          term="eco-seekers"
          label="Job Seekers"
          value={totalSeekers}
          {...legacyCardExtras(explain, totalSeekers, 0.85, "registered seekers in region")}
        />
      </div>
      <GapTable jobs={jobs} />

      <ApplicationsDrilldown
        open={drillOpen}
        onOpenChange={setDrillOpen}
        applications={applications}
      />
    </div>
  );
}
