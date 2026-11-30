import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useProgram } from "@/programs/context";
import { useProgramAggregates } from "@/programs/useProgramAggregates";
import { ProgramAnalytics } from "@/components/metrics/ProgramAnalytics";
import {
  OverviewFilters,
  type OverviewFilterValue,
} from "@/components/metrics/OverviewFilters";
import { useAuth } from "@/auth/context";
import { isBlueDotsV2Pilot } from "@/auth/permissions";
import { pilotFilters } from "@/lib/campaign-v2-filters";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Campaign Overview | Blue Dots Dashboard" },
    { name: "description", content: "Blue Dots campaign outcomes, call performance and application metrics." },
    { property: "og:title", content: "Campaign Overview | Blue Dots Dashboard" },
    { property: "og:description", content: "Blue Dots campaign outcomes, call performance and application metrics." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Overview,
});

function Overview() {
  const { config } = useProgram();
  const isDkb = config.id === "dkb";
  const [filters, setFilters] = useState<OverviewFilterValue>({
    state: "all",
    dateFrom: null,
    dateTo: null,
    campaignType: "all",
    channel: "all",
  });
  const { session } = useAuth();
  const pilot = isBlueDotsV2Pilot(session?.email);
  const pf = pilot ? pilotFilters(config.id, filters) : null;
  const query = useProgramAggregates(config, pf ? pf.filters : filters);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <OverviewFilters value={filters} onChange={setFilters} showCampaignType={!isDkb} showChannel />
        {query.isFetching && (
          <span className="text-xs text-muted-foreground">Updating…</span>
        )}
      </div>
      {pf?.note && <p className="-mt-3 text-xs text-muted-foreground">{pf.note}</p>}
      {pilot && isDkb && filters.channel === "inbound" && (
        <p className="-mt-3 text-xs text-muted-foreground">Inbound shows calls providers made to the DKB inbound line (tagged with their city).</p>
      )}
      <ProgramAnalytics
        config={config}
        filters={pf ? pf.filters : filters}
        campaign={pf?.filters.campaign ?? undefined}
        pilot={pilot}
        onClearFilters={() =>
          setFilters({
            state: "all",
            dateFrom: null,
            dateTo: null,
            campaignType: "all",
            channel: "all",
          })
        }
      />
    </div>
  );
}
