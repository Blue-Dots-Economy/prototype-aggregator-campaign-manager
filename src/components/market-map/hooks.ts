import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { fetchMarketMap } from "@/lib/market-map.functions";

/** Market numbers from the live Blue Dots tables (the server keeps them 10 minutes). */
export function useMarketData() {
  const fn = useServerFn(fetchMarketMap);
  return useQuery({ queryKey: ["pilot-market-map"], queryFn: () => fn(), staleTime: 10 * 60_000, retry: 1 });
}
