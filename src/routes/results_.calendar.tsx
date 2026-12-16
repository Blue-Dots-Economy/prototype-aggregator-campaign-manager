import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "@/components/pilot-calendar/CalendarPage";
import { istToday } from "@/lib/pilot-calendar";

// Pilot page under /results: only the Results pilot login opens it (see isResultsPilotRoute).
export const Route = createFileRoute("/results_/calendar")({
  validateSearch: (s: Record<string, unknown>): { month?: string } => ({
    month: typeof s.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s.month) ? s.month : undefined,
  }),
  head: () => ({ meta: [{ title: "Calendar | Blue Dots Dashboard" }] }),
  component: function Calendar() {
    const { month } = Route.useSearch();
    const navigate = Route.useNavigate();
    return <CalendarPage month={month ?? istToday().slice(0, 7)} onMonth={(m) => navigate({ search: { month: m } })} />;
  },
});
