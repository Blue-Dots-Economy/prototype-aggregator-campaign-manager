import { createFileRoute, notFound } from "@tanstack/react-router";
import { PlanPage } from "@/components/autopilot/PlanPage";
import { istDay } from "@/lib/autopilot/model";

export const Route = createFileRoute("/tonight_/$city")({
  validateSearch: (search: Record<string, unknown>): { day?: string; page: number } => {
    const day = search["day"];
    const page = Number(search["page"] ?? 1);
    return { ...(typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? { day } : {}), page: Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1 };
  },
  beforeLoad: ({ params }) => { if (params.city !== "gzb" && params.city !== "hubli") throw notFound(); },
  head: () => ({ meta: [
    { title: "Autopilot draft lists | Blue Dots Dashboard" },
    { name: "description", content: "Review, confirm and schedule one city’s Autopilot calling lists." },
    { property: "og:title", content: "Autopilot draft lists | Blue Dots Dashboard" },
    { property: "og:description", content: "Review, confirm and schedule one city’s Autopilot calling lists." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex,nofollow" },
  ] }),
  notFoundComponent: () => <div className="rounded-md border p-6 text-sm">Unknown Autopilot city.</div>,
  component: CityPlanRoute,
});

function CityPlanRoute() {
  const { city } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const day = search.day ?? istDay();
  return <PlanPage city={city as "gzb" | "hubli"} day={day} page={search.page} onPage={(page) => navigate({ to: ".", search: (previous) => ({ ...previous, day, page }) })} />;
}
