import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/autopilot")({
  beforeLoad: () => { throw redirect({ to: "/tonight", search: {} }); },
});
