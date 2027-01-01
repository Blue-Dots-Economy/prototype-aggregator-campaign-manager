import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { PageError } from "./components/PageError";

export const getRouter = () => {
  // Queries without their own settings: reuse data for 30 s and don't refetch on every tab focus.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 } },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Load a page's code when its link is hovered or focused, so navigation feels instant.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    // A page that crashes shows its error inside the menu and top bar, not over the whole screen.
    defaultErrorComponent: PageError,
  });

  return router;
};
