import { createFileRoute } from "@tanstack/react-router";
import { useProgram } from "@/programs/context";
import { useProgramAggregates } from "@/programs/useProgramAggregates";
import { ProgramAnalytics } from "@/components/metrics/ProgramAnalytics";
import {
  OverviewFilters,
  type OverviewFilterValue,
} from "@/components/metrics/OverviewFilters";
import { useAuth } from "@/auth/context";
import { isGhaziabadScoped } from "@/auth/permissions";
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
  // Filters live in the URL so a refresh, back button or shared link keeps them.
  validateSearch: (s: Record<string, unknown>): { state?: string; from?: string; to?: string; type?: string; channel?: string } => {
    const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
    return { state: str(s.state), from: str(s.from), to: str(s.to), type: str(s.type), channel: str(s.channel) };
  },
  component: Overview,
});

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const pick = <T extends string>(v: string | undefined, ok: readonly T[], fallback: T): T =>
  (ok as readonly string[]).includes(v ?? "") ? (v as T) : fallback;

function Overview() {
  const { session } = useAuth();
  const voicera = session?.role === "voicera";
  // The server pins these logins to Ghaziabad, so never label their numbers KA or All.
  const gzbOnly = isGhaziabadScoped(session?.role, session?.district);
  const { config: selectedConfig } = useProgram();
  const config = voicera ? registry.kkb : selectedConfig;
  const isDkb = config.id === "dkb";
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const filters: OverviewFilterValue = {
    state: pick(search.state, ["all", "GZB", "KA"] as const, "all"),
    dateFrom: search.from && DAY_KEY.test(search.from) ? search.from : null,
    dateTo: search.to && DAY_KEY.test(search.to) ? search.to : null,
    campaignType: pick(search.type, ["all", "normal", "higher_education"] as const, "all"),
    channel: pick(search.channel, ["all", "outbound", "inbound"] as const, "all"),
  };
  const setFilters = (next: OverviewFilterValue) =>
    navigate({
      search: {
        state: next.state === "all" ? undefined : next.state,
        from: next.dateFrom ?? undefined,
        to: next.dateTo ?? undefined,
        type: next.campaignType === "all" ? undefined : next.campaignType,
        channel: next.channel === "all" ? undefined : next.channel,
      },
      replace: true,
    });
  const effectiveFilters: OverviewFilterValue = voicera
    ? { state: "KA", dateFrom: "2026-12-02", dateTo: null, campaignType: "all", channel: "all" }
    : { ...filters, ...(isDkb ? { campaignType: "all" as const } : {}), ...(gzbOnly ? { state: "GZB" as const } : {}) }; // DKB hides the campaign-type filter, so a KKB value must not carry over
  const query = useProgramAggregates(config, effectiveFilters);

  const filterRow = (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      {voicera ? <span className="text-xs text-muted-foreground">Karnataka · from 2 Dec 2026 · Read-only</span> : <div className="flex items-center gap-2 flex-wrap">{gzbOnly && <span className="text-xs text-muted-foreground">Ghaziabad</span>}<OverviewFilters value={filters} onChange={setFilters} showCampaignType={!isDkb} showChannel showState={!gzbOnly} /></div>}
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
      <ProgramAnalytics
        config={config}
        filters={effectiveFilters}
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
