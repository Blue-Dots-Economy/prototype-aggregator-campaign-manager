import { createFileRoute } from "@tanstack/react-router";
import { UsersRolesSection } from "@/components/settings/UsersRolesSection";

// Pilot page under /results: only the Results pilot login opens it (see isResultsPilotRoute). The server still needs an admin.
export const Route = createFileRoute("/results_/users")({
  head: () => ({ meta: [{ title: "Users | Blue Dots Dashboard" }] }),
  component: () => <UsersRolesSection confirmDeactivate />,
});
