import { createFileRoute } from "@tanstack/react-router";
import { UsersRolesSection } from "@/components/settings/UsersRolesSection";
import { PageHeader } from "@/components/explain/PageHeader";

// Pilot page under /results: only the Results pilot login opens it (see isResultsPilotRoute). The server still needs an admin.
export const Route = createFileRoute("/results_/users")({
  head: () => ({ meta: [{ title: "Users | Blue Dots Dashboard" }] }),
  component: () => (
    <div className="space-y-4">
      <PageHeader title="Users" purpose="Every login, its role and whether it can sign in." sources={["app"]} />
      <UsersRolesSection confirmDeactivate />
    </div>
  ),
});
