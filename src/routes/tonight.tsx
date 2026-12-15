import { createFileRoute } from "@tanstack/react-router";
import { TonightBoard } from "@/components/v2/ops/TonightBoard";
import { istDay } from "@/lib/autopilot/model";

const head = () => ({ meta: [
  { title: "Call Planner | Blue Dots Dashboard" },
  { name: "description", content: "Review and approve Autopilot calling plans before the nightly deadline." },
  { property: "og:title", content: "Call Planner | Blue Dots Dashboard" },
  { property: "og:description", content: "Review and approve Autopilot calling plans before the nightly deadline." },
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
  return <TonightBoard day={day} onDay={(next) => navigate({ to: ".", search: (previous) => ({ ...previous, day: next }) })} />;
}
