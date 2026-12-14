import { createFileRoute } from "@tanstack/react-router";
import { AutopilotSettingsPage } from "@/components/autopilot/AutopilotSettingsPage";

export const Route = createFileRoute("/settings_/autopilot")({
  head: () => ({ meta: [
    { title: "Autopilot settings | Blue Dots Dashboard" },
    { name: "description", content: "Admin source rules and safeguards for read-only Autopilot planning." },
    { property: "og:title", content: "Autopilot settings | Blue Dots Dashboard" },
    { property: "og:description", content: "Admin source rules and safeguards for read-only Autopilot planning." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: AutopilotSettingsPage,
});
