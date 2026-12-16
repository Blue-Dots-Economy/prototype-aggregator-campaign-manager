import { createFileRoute } from "@tanstack/react-router";
import { PilotCampaignPage } from "@/components/pilot-campaigns/PilotCampaignPage";

// Same param as /campaigns/$campaign: $campaign = campaign_type, ?date = campaign day (YYYY-MM-DD).
// ?program picks KKB or DKB; without it the selected program is used.
export const Route = createFileRoute("/results_/campaigns_/$campaign")({
  validateSearch: (s: Record<string, unknown>) => ({
    date: typeof s.date === "string" ? s.date : undefined,
    program: s.program === "kkb" || s.program === "dkb" ? (s.program as "kkb" | "dkb") : undefined,
  }),
  head: () => ({ meta: [{ title: "Campaign | Blue Dots Dashboard" }] }),
  component: CampaignRoute,
});

function CampaignRoute() {
  const { campaign } = Route.useParams();
  const { date, program } = Route.useSearch();
  return <PilotCampaignPage campaign={campaign} date={date} program={program} />;
}
