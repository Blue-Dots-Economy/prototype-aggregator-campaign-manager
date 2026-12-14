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
import { registry } from "@/programs/registry";
import { PageHeader } from "@/components/explain/PageHeader";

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
  const { session } = useAuth();
  const voicera = session?.role === "voicera";
  const { config: selectedConfig } = useProgram();
  const config = voicera ? registry.kkb : selectedConfig;
  const isDkb = config.id === "dkb";
  const [filters, setFilters] = useState<OverviewFilterValue>({
    state: "all",
    dateFrom: null,
    dateTo: null,
    campaignType: "all",
    channel: "all",
  });
  const pilot = isBlueDotsV2Pilot(session?.email);
  const pf = pilot ? pilotFilters(config.id, filters) : null;
  const effectiveFilters: OverviewFilterValue = voicera
    ? { state: "KA", dateFrom: "2026-12-02", dateTo: null, campaignType: "all", channel: "all" }
    : pf ? pf.filters : filters;
  const query = useProgramAggregates(config, effectiveFilters);

  const filterRow = (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      {voicera ? <span className="text-xs text-muted-foreground">Karnataka · from 2 Dec 2026 · Read-only</span> : <OverviewFilters value={filters} onChange={setFilters} showCampaignType={!isDkb} showChannel />}
      {query.isFetching && (
        <span className="text-xs text-muted-foreground">Updating…</span>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campaign overview"
        purpose="How the selected program's calls turned into answers, engaged conversations and applications."
        sources={["snapshot"]}
        toolbar={filterRow}
        legacy={filterRow}
      />
      {pf?.note && <p className="-mt-3 text-xs text-muted-foreground">{pf.note}</p>}
      {pilot && isDkb && filters.channel === "inbound" && (
        <p className="-mt-3 text-xs text-muted-foreground">Inbound shows provider call records from the DKB inbound line, using available city or language tags. These are not QR-registration totals.</p>
      )}
      <ProgramAnalytics
        config={config}
        filters={effectiveFilters}
        campaign={pf?.filters.campaign ?? undefined}
        pilot={pilot}
        onClearFilters={voicera ? undefined : () =>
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
