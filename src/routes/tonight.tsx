import { createFileRoute } from "@tanstack/react-router";
import { TonightPage } from "@/components/autopilot/TonightPage";
import { istDay } from "@/lib/autopilot/model";

const head = () => ({ meta: [
  { title: "Tonight’s Autopilot | Blue Dots Dashboard" },
  { name: "description", content: "Admin review of read-only Autopilot draft calling plans." },
  { property: "og:title", content: "Tonight’s Autopilot | Blue Dots Dashboard" },
  { property: "og:description", content: "Admin review of read-only Autopilot draft calling plans." },
  { property: "og:type", content: "website" },
  { name: "twitter:card", content: "summary" },
  { name: "robots", content: "noindex,nofollow" },
] });

export const Route = createFileRoute("/tonight")({
  validateSearch: (search: Record<string, unknown>): { day?: string } => {
    const day = search["day"];
    return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? { day } : {};
  },
  head,
  component: TonightRoute,
});

function TonightRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const day = search.day ?? istDay();
  return <TonightPage day={day} onDay={(next) => navigate({ to: ".", search: (previous) => ({ ...previous, day: next }) })} />;
}
