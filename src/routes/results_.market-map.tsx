import { createFileRoute } from "@tanstack/react-router";
import { MarketMapPage } from "@/components/market-map/MarketMapPage";
import { validateMarketSearch } from "@/components/market-map/search";

// Pilot page under /results: only the Results pilot login opens it (see isResultsPilotRoute).
export const Route = createFileRoute("/results_/market-map")({
  head: () => ({ meta: [{ title: "Market map | Blue Dots Dashboard" }, { name: "robots", content: "noindex,nofollow" }] }),
  validateSearch: validateMarketSearch,
  component: MarketMapRoute,
});

function MarketMapRoute() {
  const navigate = Route.useNavigate();
  return <MarketMapPage search={Route.useSearch()} onSearch={(next) => navigate({ search: next, replace: true })} />;
}
