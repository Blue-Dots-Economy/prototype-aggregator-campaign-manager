import { createFileRoute } from "@tanstack/react-router";
import { ResultsHome } from "@/components/results-home/ResultsHome";
import { resultsSearch } from "@/lib/results-home";

// Pilot page: only the Results pilot login opens it (see isResultsPilotRoute in auth/permissions).
export const Route = createFileRoute("/results")({
  // City, calls and dates live in the link, so Back from a campaign, a reload or a shared link keeps them.
  validateSearch: (s: Record<string, unknown>) => resultsSearch(s),
  head: () => ({ meta: [{ title: "Results | Blue Dots Dashboard" }] }),
  component: function Results() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <ResultsHome search={search} onSearch={(s) => navigate({ search: s })} />;
  },
});
