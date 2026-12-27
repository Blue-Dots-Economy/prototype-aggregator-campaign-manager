import { createFileRoute } from "@tanstack/react-router";
import { MarketPage } from "@/components/market-map/MarketPage";
import { validateMarketSearch } from "@/components/market-map/search";

// Pilot page under /results. Carries the map's view (count, period, kind of work) so "Market map" returns to it.
export const Route = createFileRoute("/results_/market-map_/$marketId")({
  head: () => ({ meta: [{ title: "Market | Blue Dots Dashboard" }, { name: "robots", content: "noindex,nofollow" }] }),
  validateSearch: validateMarketSearch,
  component: MarketRoute,
});

function MarketRoute() {
  return <MarketPage marketId={Route.useParams().marketId} search={Route.useSearch()} />;
}
