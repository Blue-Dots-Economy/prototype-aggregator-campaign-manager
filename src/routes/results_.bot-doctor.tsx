import { createFileRoute } from "@tanstack/react-router";
import { BotDoctorPage } from "@/components/bot-doctor/BotDoctorPage";

// Pilot page under /results: only the Results pilot login opens it (see isResultsPilotRoute).
export const Route = createFileRoute("/results_/bot-doctor")({
  head: () => ({ meta: [
    { title: "Bot Doctor | Blue Dots Dashboard" },
    { name: "description", content: "Fixed-rule findings on bot calls from the campaign data." },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: BotDoctorPage,
});

