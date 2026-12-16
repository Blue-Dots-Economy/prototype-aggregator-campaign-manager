import { createFileRoute } from "@tanstack/react-router";
import { ResultsHome } from "@/components/results-home/ResultsHome";

// Pilot page: only the Results pilot login opens it (see isResultsPilotRoute in auth/permissions).
export const Route = createFileRoute("/results")({
  head: () => ({ meta: [{ title: "Results | Blue Dots Dashboard" }] }),
  component: ResultsHome,
});
