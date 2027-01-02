import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { fetchDistrictRollup } from "@/lib/rollup.functions";
export { nodeFor, type LiveNode, type ParticipantView } from "@/lib/rollup.view";
import { useEffect } from "react";

export function useLiveRollup(instance: string, aggregatorId?: string, coordinatorId?: string, scope: { from: string | null; to: string | null; source: string | null } = { from: null, to: null, source: null }) {
  const fn = useServerFn(fetchDistrictRollup);
  const cache = useQueryClient();
  const refresh = useMutation({ mutationFn: async () => {
    await cache.invalidateQueries({ queryKey: ["live-blue-dots"] });
    await cache.invalidateQueries({ queryKey: ["blue-dots-members"] });
    // Drill-down rows under each coordinator (UnifiedBluedots).
    await Promise.all(["scoped-seekers", "scoped-providers", "provider-fields", "coord-qrs"].map((k) => cache.invalidateQueries({ queryKey: [k] })));
  } });
  const query = useInfiniteQuery({
    queryKey: ["live-blue-dots", instance, aggregatorId ?? "", coordinatorId ?? "", scope.from ?? "", scope.to ?? "", scope.source ?? ""], initialPageParam: 0,
    queryFn: ({ pageParam }) => fn({ data: { instance, aggregatorId, coordinatorId, offset: pageParam, from: scope.from, to: scope.to, source: scope.source } }),
    getNextPageParam: page => page.available ? page.nextOffset ?? undefined : undefined,
    staleTime: 5 * 60_000,
    // Keep the old numbers only while the district is unchanged.
    placeholderData: (prev, prevQuery) => prevQuery?.queryKey[1] === instance ? prev : undefined,
  });
  useEffect(() => { if (query.hasNextPage && !query.isFetching && !query.isError) void query.fetchNextPage(); }, [query.hasNextPage, query.isFetching, query.isError, query.fetchNextPage]);
  const available = !!query.data && query.data.pages.every(p => p.available);
  // Pages are re-sorted on each read, so a sign-up between two pages can repeat an organisation: keep the first.
  const orgs = [...new Map((query.data?.pages.flatMap(p => p.available ? p.orgs : []) ?? []).map(o => [o.id, o] as const)).values()];
  const first = query.data?.pages[0];
  return { ...query, fetching: query.isFetching, orgs, available, updatedAt: first?.available ? first.updatedAt : null, refreshing: refresh.isPending, refreshError: refresh.error?.message, refresh: () => refresh.mutate(), loading: query.isPending || (query.hasNextPage && !query.isError), retry: () => void query.refetch() };
}
