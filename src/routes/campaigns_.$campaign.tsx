import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import type { ChannelValue } from "@/components/metrics/OverviewFilters";
import { format } from "date-fns";
import { useProgram } from "@/programs/context";
import { useCampaignList } from "@/programs/useProgramAggregates";
import { ProgramAnalytics } from "@/components/metrics/ProgramAnalytics";
import { CampaignVerdict } from "@/components/campaigns/CampaignVerdict";
import { CampaignSuccess } from "@/components/campaigns/CampaignSuccess";
import { CampaignVerdictDkb } from "@/components/campaigns/CampaignVerdictDkb";
import { CampaignSuccessDkb } from "@/components/campaigns/CampaignSuccessDkb";
import { humanizeCampaignType } from "@/lib/campaign-name";
import { campaignKey, findListedCampaign, regionSearch } from "@/components/campaigns/campaign-identity";
import { PageHeader } from "@/components/explain/PageHeader";
import { useExplain } from "@/components/explain/ExplainContext";
import { LoadingState, ErrorState } from "@/components/EmptyState";
import { HubliUnavailableNotice } from "@/components/HubliUnavailableNotice";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/campaigns_/$campaign")({
  validateSearch: (s: Record<string, unknown>) => ({
    date: typeof s.date === "string" ? s.date : undefined,
    channel:
      s.channel === "outbound" || s.channel === "inbound" || s.channel === "all"
        ? s.channel
        : undefined,
    // Optional: tells apart a GZB and a KA run of the same campaign on the same day.
    region: regionSearch(typeof s.region === "string" ? s.region : undefined),
  }),
  component: CampaignReviewDetail,
});


function parseDate(s: string | null): Date | null {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function CampaignReviewDetail() {
  const { campaign: rawCampaign } = Route.useParams();
  const { date, channel, region: regionParam } = Route.useSearch();
  const channelFilter = (channel ?? "all") as ChannelValue;
  const navigate = useNavigate();
  const explain = useExplain();
  const { config } = useProgram();
  const { data: campaigns, isLoading, isError, refetch, kaUnavailable } = useCampaignList(config, { channel: channelFilter });
  // This campaign belongs to one program: switching KKB/DKB goes back to that program's list.
  const programAtOpen = useRef(config.id);
  useEffect(() => {
    if (programAtOpen.current !== config.id) void navigate({ to: "/campaigns" });
  }, [config.id, navigate]);


  const sorted = useMemo(
    () =>
      (campaigns ?? [])
        .slice()
        .sort((a, b) => (b.campaignDate ?? "").localeCompare(a.campaignDate ?? "")),
    [campaigns],
  );
  const current = findListedCampaign(sorted, rawCampaign, date, regionParam);

  if (isLoading && !campaigns) return <LoadingState />;
  if (isError) return <ErrorState title="Campaign could not be loaded" message="The campaign list is unavailable. Please try again." onRetry={() => void refetch()} />;

  if (!current) {
    return (
      <div className="space-y-4">
        <Link
          to="/campaigns"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> All campaigns
        </Link>
        {/* A Hubli campaign is missing from the list when its read failed: say so instead of only "no results". */}
        {kaUnavailable && <HubliUnavailableNotice />}
        {/* Not "no calls match the filters": this page has no filters, the campaign itself is missing. */}
        <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-10 text-center">
          <p className="text-sm font-medium">Campaign not found</p>
          <p className="mt-1 text-xs text-muted-foreground">It may belong to the other program{channel && channel !== "all" ? `, have no ${channel} calls` : ""}, or the link is out of date.</p>
        </div>
      </div>
    );
  }

  const region = current.region ?? null;
  const scopeDate = current.campaignDate ?? null;
  const detailFilters = { dateFrom: scopeDate, dateTo: scopeDate, channel: channelFilter };
  const dateLabel = (() => {
    const d = parseDate(current.campaignDate);
    return d ? format(d, "MMM d, yyyy") : "—";
  })();
  const label = region ?? "all";
  const switcher = (
    <div className="w-72 max-w-full">
      <Select
        value={campaignKey(current)}
        onValueChange={(v) => {
          const next = sorted.find((c) => campaignKey(c) === v);
          if (!next) return;
          navigate({
            to: "/campaigns/$campaign",
            params: { campaign: next.campaignType },
            search: { date: next.campaignDate ?? undefined, channel: channel ?? undefined, region: regionSearch(next.region) },
          });

        }}
      >
        <SelectTrigger className="h-9">
          <SelectValue placeholder="Switch campaign" />
        </SelectTrigger>
        <SelectContent className="max-h-80">
          {sorted.map((c) => (
            <SelectItem key={campaignKey(c)} value={campaignKey(c)}>
              {humanizeCampaignType(c.campaignType)}
              {c.campaignDate ? ` · ${c.campaignDate}` : ""}
              {c.region ? ` · ${c.region}` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="space-y-6">
      {explain ? (
        <div className="space-y-1">
          <Link
            to="/campaigns"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All campaigns
          </Link>
          <PageHeader
            title={humanizeCampaignType(current.campaignType)}
            purpose="How this campaign did, and how it compares with the previous campaign and the region."
            sources={["snapshot", "raya"]}
            asOf={`Campaign date ${dateLabel}${region ? ` · ${region}` : ""}`}
            actions={switcher}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <Link
              to="/campaigns"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> All campaigns
            </Link>
            <h1 className="text-2xl font-semibold tracking-tight mt-1 truncate">
              {humanizeCampaignType(current.campaignType)}
            </h1>
            <div className="text-sm text-muted-foreground mt-0.5">
              {dateLabel}
              {region ? ` · ${region}` : ""}
            </div>
          </div>
          {switcher}
        </div>
      )}

      {/* Keyed by campaign identity: a switch remounts, so placeholder data never shows the previous campaign. */}
      <Fragment key={campaignKey(current)}>
      {config.id === "kkb" && (
        <>
          <CampaignSuccess
            campaign={current.campaignType}
            language={current.language ?? null}
            region={region}
            campaignDate={current.campaignDate ?? null}
            filters={detailFilters}
          />
          <CampaignVerdict
            campaign={current.campaignType}
            region={region}
            filters={detailFilters}
          />
        </>
      )}

      {config.id === "dkb" && (
        <>
          <CampaignSuccessDkb
            campaign={current.campaignType}
            language={current.language ?? null}
            region={region}
            campaignDate={current.campaignDate ?? null}
            filters={detailFilters}
          />
          <CampaignVerdictDkb
            campaign={current.campaignType}
            region={region}
            filters={detailFilters}
          />
        </>
      )}


      <ProgramAnalytics
        config={config}
        filters={{ state: region === "KA" || region === "GZB" ? region : "all", dateFrom: scopeDate, dateTo: scopeDate, campaignType: "all", channel: channelFilter }}
        campaign={current.campaignType}
        comparison={{ mode: "state-average", region, label }}
      />
      </Fragment>


    </div>
  );
}
