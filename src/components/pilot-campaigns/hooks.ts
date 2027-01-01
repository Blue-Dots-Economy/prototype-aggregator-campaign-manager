import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listCampaignRequests } from "@/lib/campaign-requests.functions";
import { listProgramLiveBatches } from "@/lib/raya-live.functions";
import { mergeCampaigns, type RequestRow } from "@/lib/pilot-campaigns";
import type { ProgramConfig } from "@/programs/registry";
import { useCampaignList } from "@/programs/useProgramAggregates";

/** Every campaign of one program at any stage. All three reads are existing read-only server functions. */
export function usePilotCampaignRows(config: ProgramConfig) {
  const results = useCampaignList(config);
  const listRequests = useServerFn(listCampaignRequests);
  const requests = useQuery({
    queryKey: ["campaign-requests", config.id],
    queryFn: () => listRequests({ data: { program: config.id } }) as Promise<RequestRow[]>,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const listLive = useServerFn(listProgramLiveBatches);
  // Same key and function as the Campaigns page, so both share one Raya read. No polling: Raya is rate limited.
  const live = useQuery({
    queryKey: ["live-batches", config.id],
    queryFn: () => listLive({ data: { program: config.id } }),
    staleTime: 20_000,
    refetchOnWindowFocus: false,
  });
  const liveBatches = live.data?.ok ? live.data.batches : undefined;
  const rows = useMemo(
    () => mergeCampaigns(results.data ?? [], requests.data ?? [], liveBatches ?? []),
    [results.data, requests.data, liveBatches],
  );
  const failed = live.data?.ok ? live.data.failedAgents ?? [] : [];
  const liveError = live.data && !live.data.ok ? live.data.error : live.isError ? (live.error as Error).message
    : failed.length ? `no batches for ${failed.join(", ")}` : null;
  return {
    rows,
    loading: results.isLoading && !results.data,
    error: results.isError ? results.error : null,
    kaUnavailable: results.kaUnavailable,
    refetch: () => { void results.refetch(); if (requests.isError) void requests.refetch(); },
    requestsLoading: requests.isLoading,
    requestsError: requests.isError ? (requests.error as Error).message : null,
    liveError,
    liveLoading: live.isLoading,
  };
}
