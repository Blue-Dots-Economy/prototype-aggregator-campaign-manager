import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listCampaignRequests } from "@/lib/campaign-requests.functions";
import type { RequestRow } from "@/lib/pilot-calendar";

/** Every campaign request (read only). Its own hook so the page test can mock it. */
export function useCampaignRequests() {
  const fn = useServerFn(listCampaignRequests);
  // shortcut: the server fn has no date filter, so the page filters by month; add one if the table grows large.
  return useQuery<RequestRow[]>({
    queryKey: ["campaign-requests", "all"],
    queryFn: async () => (await fn({ data: {} })) as RequestRow[],
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
