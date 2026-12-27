import { createFileRoute, redirect } from "@tanstack/react-router";

// The District dashboard is now the "By area" view of My Bluedots; old links and bookmarks land there.
export const Route = createFileRoute("/district")({
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/user-level-analysis", search: { ...(search as Record<string, unknown>), by: "area" } });
  },
});
