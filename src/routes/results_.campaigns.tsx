import { createFileRoute } from "@tanstack/react-router";
import { PilotCampaignsPage } from "@/components/pilot-campaigns/PilotCampaignsPage";

// Pilot page under /results: only the Results pilot login opens it (see isResultsPilotRoute in auth/permissions).
export const Route = createFileRoute("/results_/campaigns")({
  head: () => ({ meta: [{ title: "Campaigns | Blue Dots Dashboard" }] }),
  component: PilotCampaignsPage,
});
