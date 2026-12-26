import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getConcurrencyUsage } from "@/lib/concurrency.functions";
import { useConcurrencyCap } from "@/lib/concurrency-cap";

export interface ConcurrencyUsage {
  cap: number;
  used: number;
  available: number | null;
  batches: {
    program: string;
    agentName: string;
    agentId: string;
    batchId: string;
    batchName: string;
    concurrency: number;
    status: string;
  }[];
  error?: string;
  partial?: boolean;
}

export function useConcurrencyUsage(options: { enabled?: boolean; fresh?: boolean } = {}) {
  const cap = useConcurrencyCap();
  const fn = useServerFn(getConcurrencyUsage);
  return useQuery<ConcurrencyUsage>({
    queryKey: ["concurrency-usage", cap, !!options.fresh],
    queryFn: () => fn({ data: { cap, fresh: options.fresh } }) as Promise<ConcurrencyUsage>,
    enabled: options.enabled ?? true,
    staleTime: 60_000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
}

export function useRefreshConcurrency() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["concurrency-usage"] });
}
