import { createFileRoute } from "@tanstack/react-router";
import { CallsPage } from "@/components/pilot-calls/CallsPage";
import { parseCallsSearch } from "@/components/pilot-calls/calls-view";

// Pilot page under /results: only the Results pilot login opens it (see isResultsPilotRoute).
export const Route = createFileRoute("/results_/calls")({
  head: () => ({ meta: [{ title: "Calls | Blue Dots Dashboard" }, { name: "robots", content: "noindex,nofollow" }] }),
  validateSearch: parseCallsSearch,
  component: CallsPage,
});
