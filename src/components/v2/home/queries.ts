// Shared reads for the Home, city and bot pages. Every function here is an existing pilot read,
// except getRegistryBrief (src/lib/v2/home-registry.functions.ts).
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/auth/context";
import { listProgramAgents } from "@/lib/agents.functions";
import { issuesFn } from "@/lib/bot-doctor.functions";
import { isRetiredAgent } from "@/lib/bot-doctor/bots";
import { listProgramLiveBatches } from "@/lib/raya-live.functions";
import { fetchRayaSyncDashboard } from "@/lib/raya-sync.functions";
import { getCallsOverview, getResultsOverview } from "@/lib/results.functions";
import type { ResultsFilters } from "@/lib/results.types";
import { fetchEcosystemData } from "@/lib/ecosystem.functions";
import { getRegistryBrief } from "@/lib/v2/home-registry.functions";
import type { PeriodRange } from "@/lib/period";

const base = { staleTime: 60_000, placeholderData: keepPreviousData, refetchOnWindowFocus: false } as const;

/** Raya call numbers (results_overview + calls_overview) for one scope. */
export function useCalls(filters: ResultsFilters, enabled = true) {
  const { session } = useAuth();
  const overviewFn = useServerFn(getResultsOverview);
  const callsFn = useServerFn(getCallsOverview);
  const overview = useQuery({ ...base, enabled, queryKey: ["results-overview", session?.email, filters], queryFn: () => overviewFn({ data: filters }) });
  const calls = useQuery({ ...base, enabled, queryKey: ["calls-overview", session?.email, filters], queryFn: () => callsFn({ data: filters }) });
  return { overview, calls };
}

export function useRegistry(r: PeriodRange) {
  const fn = useServerFn(getRegistryBrief);
  const data = { from: r.from, to: r.to, prevFrom: r.prevFrom, prevTo: r.prevTo };
  return useQuery({ ...base, queryKey: ["v2-registry", data], queryFn: () => fn({ data }) });
}

/** Registered KKB and DKB bots, retired ones hidden. */
export function useBots() {
  const fn = useServerFn(listProgramAgents);
  return useQuery({
    ...base, staleTime: 5 * 60_000, queryKey: ["v2-bots"],
    queryFn: async () => (await fn({ data: {} })).filter((a) => (a.program === "kkb" || a.program === "dkb") && !isRetiredAgent(a.name)),
  });
}

export function useIssues() {
  const fn = useServerFn(issuesFn);
  return useQuery({ ...base, staleTime: 5 * 60_000, queryKey: ["v2-bot-issues", 7], queryFn: () => fn({ data: { days: 7 } }) });
}

export function useSync() {
  const fn = useServerFn(fetchRayaSyncDashboard);
  return useQuery({ ...base, queryKey: ["v2-raya-sync"], queryFn: () => fn(), retry: false });
}

export function useLiveBatches() {
  const fn = useServerFn(listProgramLiveBatches);
  return useQuery({
    ...base, queryKey: ["v2-live-batches"],
    queryFn: async () => {
      const [kkb, dkb] = await Promise.all([fn({ data: { program: "kkb" } }), fn({ data: { program: "dkb" } })]);
      return { batches: [...kkb.batches, ...dkb.batches], error: kkb.error ?? dkb.error };
    },
  });
}

export function useEcosystem(state: string, district: string) {
  const fn = useServerFn(fetchEcosystemData);
  return useQuery({ ...base, staleTime: 5 * 60_000, queryKey: ["ecosystem", state, district], queryFn: () => fn({ data: { state, district } }) });
}

/** Voicemail calls by agent id, so answered can leave voicemail out. */
export const voicemailByAgent = (agents: { agent_id: string; voicemail: number }[] | undefined) =>
  Object.fromEntries((agents ?? []).map((a) => [a.agent_id, a.voicemail]));
