import { createFileRoute } from "@tanstack/react-router";
import { PilotCampaignPage } from "@/components/pilot-campaigns/PilotCampaignPage";

// Same param as /campaigns/$campaign: $campaign = campaign_type, ?date = campaign day (YYYY-MM-DD).
// ?program picks KKB or DKB; without it the selected program is used.
export const Route = createFileRoute("/results_/campaigns_/$campaign")({
  validateSearch: (s: Record<string, unknown>) => ({
    date: typeof s.date === "string" ? s.date : undefined,
    program: s.program === "kkb" || s.program === "dkb" ? (s.program as "kkb" | "dkb") : undefined,
    // Same type on the same day in both cities: ?region picks GZB or KA.
    region: s.region === "GZB" || s.region === "KA" ? (s.region as "GZB" | "KA") : undefined,
    // The channel filter the campaign was opened with, so its page counts the same calls.
    channel: s.channel === "inbound" || s.channel === "outbound" ? (s.channel as "inbound" | "outbound") : undefined,
    // The exact row: a declined request and its resubmission share name, day and region.
    row: typeof s.row === "string" ? s.row : undefined,
  }),
  head: () => ({ meta: [{ title: "Campaign | Blue Dots Dashboard" }] }),
  component: CampaignRoute,
});

function CampaignRoute() {
  const { campaign } = Route.useParams();
  const { date, program, region, channel, row } = Route.useSearch();
  return <PilotCampaignPage campaign={campaign} date={date} program={program} region={region} channel={channel} row={row} />;
}
