import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { legacyPlanCityFn } from "@/lib/autopilot.functions";

export const Route = createFileRoute("/autopilot_/$planId")({
  beforeLoad: async ({ params }) => {
    const planId = Number(params.planId);
    if (!Number.isSafeInteger(planId) || planId <= 0) throw notFound();
    const city = await legacyPlanCityFn({ data: { planId } });
    if (!city) throw notFound();
    throw redirect({ to: "/tonight/$city", params: { city }, search: { page: 1 } });
  },
  notFoundComponent: () => <div className="rounded-md border p-6 text-sm">Autopilot plan not found.</div>,
});
