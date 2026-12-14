import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { fetchSyncSources } from "@/lib/v2/sync-sources.functions";
import { chipSources } from "@/lib/v2/sync-freshness";

/**
 * Freshness of every data source, for the Sync Keeper board and any pilot page's FreshnessChip:
 * `<FreshnessChip sources={useSyncFreshness().chip(["raya"])} />`. Pilot only (server checks).
 */
export function useSyncFreshness() {
  const fn = useServerFn(fetchSyncSources);
  const query = useQuery({ queryKey: ["sync-sources"], queryFn: () => fn(), staleTime: 5 * 60_000, retry: 1 });
  const sources = query.data ?? [];
  const raya = sources.find((s) => s.key === "raya");
  return {
    query,
    sources,
    /** True only when the Raya copy was read and holds no calls. */
    rayaEmpty: raya?.rows === 0,
    chip: (keys?: string[]) => chipSources(sources, keys),
  };
}
