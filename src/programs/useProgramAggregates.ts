import { useEffect } from "react";
import { useQuery, useMutation, useQueryClient, keepPreviousData, type UseQueryResult } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  fetchProgramAggregates,
  fetchProgramSyncInfo,
  syncProgramSnapshot,
  fetchKkbDropAnalysis,
  fetchDkbDropAnalysis,
  fetchCampaignList,
  fetchFunnelDurations,
  type AggregatePayload,
  type KkbDropAnalysisPayload,
  fetchKkbCallOutcomes,
  type CampaignListPayload,
  type CallOutcomesPayload,
  type FunnelDurationsPayload,
} from "@/lib/snapshot.functions";
import {
  fetchReviewCalls,
  fetchReviewCallsByIds,
  fetchReviewCall,
  fetchReviewMap,
  fetchExistingReviews,
  type ReviewDataset,
} from "@/lib/review.functions";
import type { ProgramConfig, ProgramId } from "./registry";
import { toast } from "sonner";
import { useAuth } from "@/auth/context";
import { canSyncSnapshot } from "@/auth/permissions";


export interface OverviewFilters {
  state?: string;             // 'all' | 'GZB' | 'KA'
  dateFrom?: string | null;   // YYYY-MM-DD
  dateTo?: string | null;     // YYYY-MM-DD
  campaignType?: string;      // 'all' | 'normal' | 'higher_education'
  campaign?: string | null;   // exact campaign_type value (Campaign Review scope)
  channel?: string;           // 'all' | 'outbound' | 'inbound'
}

const STALE_AFTER_MS = 4 * 60 * 60_000; // 4 hours — on-load freshness trigger

export function keepPreviousForKey<T>(previous: T | undefined, previousQuery: { queryKey: readonly unknown[] } | undefined, key: string): T | undefined {
  return previousQuery?.queryKey[1] === key ? previous : undefined;
}

/** Keeps the first row per call_id; rows without a call_id are all kept. */
export function dedupeByCallId<T extends Record<string, string>>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    if (!r.call_id) return true;
    if (seen.has(r.call_id)) return false;
    seen.add(r.call_id);
    return true;
  });
}

/** Keeps `data` in the shape callers already use and lifts the server's "Hubli read failed" flag beside it. */
function liftKaFlag<P extends { kaUnavailable?: boolean }, R>(q: UseQueryResult<P>, pick: (p: P) => R) {
  return { ...q, data: q.data === undefined ? undefined : pick(q.data), kaUnavailable: q.data?.kaUnavailable === true };
}

export function useProgramAggregates(config: ProgramConfig, filters?: OverviewFilters, enabled = true) {
  const { session } = useAuth();
  const fn = useServerFn(fetchProgramAggregates);
  const state = filters?.state ?? "all";
  const dateFrom = filters?.dateFrom ?? null;
  const dateTo = filters?.dateTo ?? null;
  const campaignType = filters?.campaignType ?? "all";
  const campaign = filters?.campaign ?? null;
  const channel = filters?.channel ?? "all";
  const query = useQuery<AggregatePayload>({
    queryKey: ["program-aggregates", config.id, state, dateFrom, dateTo, campaignType, campaign, channel],
    queryFn: () => fn({ data: { program: config.id, state, dateFrom, dateTo, campaignType, campaign, channel } }),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    placeholderData: (previous, previousQuery) => keepPreviousForKey(previous, previousQuery, config.id),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: session?.role === "voicera" ? "always" : false,
    refetchInterval: false,
    retry: 1,
    retryDelay: 1500,
    enabled,
  });
  return query;
}

export function useKkbDropAnalysis(filters?: OverviewFilters, enabled = true) {
  const fn = useServerFn(fetchKkbDropAnalysis);
  const state = filters?.state ?? "all";
  const dateFrom = filters?.dateFrom ?? null;
  const dateTo = filters?.dateTo ?? null;
  const campaignType = filters?.campaignType ?? "all";
  const campaign = filters?.campaign ?? null;
  const channel = filters?.channel ?? "all";
  return useQuery<KkbDropAnalysisPayload>({
    queryKey: ["kkb-drop-analysis", state, dateFrom, dateTo, campaignType, campaign, channel],
    enabled,
    queryFn: () => fn({ data: { state, dateFrom, dateTo, campaignType, campaign, channel } }),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
    retryDelay: 1500,
  });
}

export function useKkbCallOutcomes(filters?: OverviewFilters, enabled = true) {
  const fn = useServerFn(fetchKkbCallOutcomes);
  const state = filters?.state ?? "all";
  const dateFrom = filters?.dateFrom ?? null;
  const dateTo = filters?.dateTo ?? null;
  const campaignType = filters?.campaignType ?? "all";
  const campaign = filters?.campaign ?? null;
  const channel = filters?.channel ?? "all";
  return liftKaFlag(useQuery<CallOutcomesPayload>({
    queryKey: ["kkb-call-outcomes", state, dateFrom, dateTo, campaignType, campaign, channel],
    queryFn: () => fn({ data: { state, dateFrom, dateTo, campaignType, campaign, channel } }),
    enabled,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
    retryDelay: 1500,
  }), (p) => p.outcomes);
}

export function useFunnelDurations(config: ProgramConfig, filters?: OverviewFilters) {
  const fn = useServerFn(fetchFunnelDurations);
  const state = filters?.state ?? "all";
  const dateFrom = filters?.dateFrom ?? null;
  const dateTo = filters?.dateTo ?? null;
  const campaignType = filters?.campaignType ?? "all";
  const campaign = filters?.campaign ?? null;
  const channel = filters?.channel ?? "all";
  return liftKaFlag(useQuery<FunnelDurationsPayload>({
    queryKey: ["funnel-durations", config.id, state, dateFrom, dateTo, campaignType, campaign, channel],
    queryFn: () => fn({ data: { program: config.id, state, dateFrom, dateTo, campaignType, campaign, channel } }),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    placeholderData: (previous, previousQuery) => keepPreviousForKey(previous, previousQuery, config.id),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
    retryDelay: 1500,
  }), (p) => p.durations);
}

export function useDkbDropAnalysis(filters?: OverviewFilters, enabled = true) {
  const { session } = useAuth();
  const fn = useServerFn(fetchDkbDropAnalysis);
  const state = filters?.state ?? "all";
  const dateFrom = filters?.dateFrom ?? null;
  const dateTo = filters?.dateTo ?? null;
  const campaignType = filters?.campaignType ?? "all";
  const campaign = filters?.campaign ?? null;
  const channel = filters?.channel ?? "all";
  return useQuery<KkbDropAnalysisPayload>({
    queryKey: ["dkb-drop-analysis", state, dateFrom, dateTo, campaignType, campaign, channel],
    enabled: enabled && session?.role !== "voicera",
    queryFn: () => fn({ data: { state, dateFrom, dateTo, campaignType, campaign, channel } }),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
    retryDelay: 1500,
  });
}

export function useCampaignList(
  config: ProgramConfig,
  filters?: Pick<OverviewFilters, "state" | "dateFrom" | "dateTo" | "channel">,
) {
  const fn = useServerFn(fetchCampaignList);
  const state = filters?.state ?? "all";
  const dateFrom = filters?.dateFrom ?? null;
  const dateTo = filters?.dateTo ?? null;
  const channel = filters?.channel ?? "all";
  return liftKaFlag(useQuery<CampaignListPayload>({
    queryKey: ["campaign-list", config.id, state, dateFrom, dateTo, channel],
    queryFn: () => fn({ data: { program: config.id, state, dateFrom, dateTo, channel } }),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    placeholderData: (previous, previousQuery) => keepPreviousForKey(previous, previousQuery, config.id),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
    retryDelay: 1500,
  }), (p) => p.items);
}

/** Last sync time for the top bar; a small read instead of the all-time aggregate. */
export function useProgramSyncInfo(programId: ProgramId, enabled = true) {
  const fn = useServerFn(fetchProgramSyncInfo);
  return useQuery({
    queryKey: ["program-sync-info", programId],
    queryFn: () => fn({ data: { program: programId } }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
    enabled,
  });
}

const CALL_ROWS_KEYS = new Set([
  "program-sync-info", "program-aggregates", "campaign-list", "kkb-drop-analysis", "dkb-drop-analysis", "funnel-durations",
  "kkb-call-outcomes", "campaign-causes", "dkb-campaign-causes", "program-rows", "call-detail",
  "pilot-calls", "bot-doctor-campaign", // Calls list and Bot Doctor read call_rows too
]);

/** Query keys whose data comes from call_rows and must refetch after a sync. */
export function isCallRowsQueryKey(key: readonly unknown[]): boolean {
  const head = typeof key[0] === "string" ? key[0] : "";
  return CALL_ROWS_KEYS.has(head) || head.startsWith("review-");
}

export function useSyncProgram(programId: ProgramId) {
  const qc = useQueryClient();
  const fn = useServerFn(syncProgramSnapshot);
  return useMutation({
    mutationFn: (vars?: { force?: boolean; silent?: boolean }) =>
      fn({ data: { program: programId, force: vars?.force ?? false } }).then((r) => ({
        ...r,
        silent: vars?.silent ?? false,
      })),
    onSuccess: (res) => {
      // A sync changes call_rows, so refresh every query built on it (aggregates, campaign lists,
      // drop analysis, funnel durations, cause breakdowns, review lists) — but not unrelated
      // heavy reads such as My Bluedots.
      qc.invalidateQueries({ predicate: (q) => isCallRowsQueryKey(q.queryKey) });
      // Pages not on screen do not refetch when opened (refetchOnMount: false), so drop their old numbers.
      qc.removeQueries({ predicate: (q) => isCallRowsQueryKey(q.queryKey), type: "inactive" });
      if (res.silent) return;
      if (res.skipped) return; // a sync was already running — nothing to brag about
      if (res.ok) toast.success(`Synced · ${res.rowCount} rows`);
      else if (res.errors.length > 0) toast.error(res.errors[0].message);

    },
    onError: (e, vars) => {
      if (vars?.silent) return;
      toast.error(e instanceof Error ? e.message : "Sync failed");
    },
  });
}

/**
 * Auto-trigger a background sync when the visible snapshot is older than
 * STALE_AFTER_MS. Non-blocking — the current snapshot stays on screen and the
 * aggregates refetch when the sync finishes.
 */
/** Sync only once the snapshot has loaded and is missing or older than staleAfterMs. */
export function shouldAutoSync(lastSyncedAt: string | null | undefined, loaded: boolean, now: number, staleAfterMs: number): boolean {
  if (!loaded) return false;
  if (!lastSyncedAt) return true;
  return now - new Date(lastSyncedAt).getTime() > staleAfterMs;
}

export function useAutoFreshness(programId: ProgramId, lastSyncedAt: string | null | undefined, loaded: boolean) {
  const { session } = useAuth();
  const sync = useSyncProgram(programId);
  useEffect(() => {
    if (!canSyncSnapshot(session?.role, session?.district)) return;
    if (sync.isPending) return;
    if (shouldAutoSync(lastSyncedAt, loaded, Date.now(), STALE_AFTER_MS)) {
      sync.mutate({ silent: true });
    }
    // We intentionally only re-run when the program, the timestamp or the load state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId, lastSyncedAt, loaded, session?.role, session?.district]);
  return sync;
}

export function useReviewCallsByIds(dataset: ReviewDataset, ids: string[], opts?: { enabled?: boolean; cityCampaign?: string; dateFrom?: string }) {
  const fn = useServerFn(fetchReviewCallsByIds);
  const sorted = [...ids].sort();
  let h = 0;
  for (const id of sorted) for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  const key = `${sorted.length}:${h}:${sorted[0] ?? ""}:${sorted[sorted.length - 1] ?? ""}`;
  return useQuery<Array<Record<string, string>>>({
    queryKey: ["review-calls-by-ids", dataset, key, opts?.cityCampaign, opts?.dateFrom],
    queryFn: () => fn({ data: { dataset, ids: sorted, cityCampaign: opts?.cityCampaign, dateFrom: opts?.dateFrom } }),
    enabled: (opts?.enabled ?? true) && ids.length > 0,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
    retryDelay: 1500,
  });
}

const REVIEW_PAGE = 1000;
const REVIEW_PAGE_CONCURRENCY = 6;

export function useReviewCalls(dataset: ReviewDataset, opts?: { enabled?: boolean; cityCampaign?: string; dateFrom?: string }) {
  const fn = useServerFn(fetchReviewCalls);
  return useQuery<Array<Record<string, string>>>({
    queryKey: ["review-calls", dataset, opts?.cityCampaign, opts?.dateFrom],
    queryFn: async () => {
      const base = { dataset, cityCampaign: opts?.cityCampaign, dateFrom: opts?.dateFrom };
      // KKB with no city: Hubli may live in the KA project; the server returns nothing when it does not.
      const [main, ka] = await Promise.all([
        loadReviewSlices(fn, base),
        dataset === "kkb" && !opts?.cityCampaign ? loadReviewSlices(fn, { ...base, kaProject: true }) : [],
      ]);
      // Offset paging can repeat a row across slices.
      return dedupeByCallId([...main, ...ka]);
    },
    enabled: opts?.enabled ?? true,
    staleTime: 60_000,
    gcTime: 30 * 60_000,
    placeholderData: (previous, previousQuery) => keepPreviousForKey(previous, previousQuery, dataset),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
    retryDelay: 1500,
  });
}

async function loadReviewSlices(
  fn: (a: { data: Parameters<typeof fetchReviewCalls>[0]["data"] }) => Promise<Awaited<ReturnType<typeof fetchReviewCalls>>>,
  base: { dataset: ReviewDataset; cityCampaign?: string; dateFrom?: string; kaProject?: boolean },
): Promise<Array<Record<string, string>>> {
      // The full list is larger than one server-function response can carry, so
      // pull it in slices and stitch them back into the server's order.
      const first = await fn({ data: { ...base, offset: 0, limit: REVIEW_PAGE } });
      // The database may hand back fewer rows than asked; step by what actually
      // arrived so no slice of calls is ever skipped.
      const step = first.rows.length || REVIEW_PAGE;
      const slots: Array<Array<Record<string, string>>> = [first.rows];
      const offsets: number[] = [];
      for (let o = step; o < first.total; o += step) offsets.push(o);
      let next = 0;
      const worker = async () => {
        while (next < offsets.length) {
          const i = next++;
          const page = await fn({ data: { ...base, offset: offsets[i], limit: REVIEW_PAGE } });
          slots[i + 1] = page.rows;
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(REVIEW_PAGE_CONCURRENCY, offsets.length) }, worker),
      );
      return slots.flat();
}

/** Single call's metadata for the transcript review page — no full-table load. */
export function useReviewCall(dataset: ReviewDataset, callId: string | undefined) {
  const fn = useServerFn(fetchReviewCall);
  return useQuery<Record<string, string> | null>({
    queryKey: ["review-call", dataset, callId],
    queryFn: () => fn({ data: { dataset, callId: callId ?? "" } }),
    enabled: !!callId,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
    retryDelay: 1500,
  });
}

export function useReviewMap() {
  const fn = useServerFn(fetchReviewMap);
  return useQuery<
    Array<{ call_id: string | null; job_id: string | null; reviewer_email: string | null }>
  >({
    queryKey: ["review-map"],
    queryFn: () => fn({}),
    staleTime: 60_000,
    gcTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
    retryDelay: 1500,
  });
}

export function useExistingReviews(callId?: string | null, jobId?: string | null, dataset?: ReviewDataset) {
  const fn = useServerFn(fetchExistingReviews);
  const enabled = Boolean((callId ?? "").trim() || (jobId ?? "").trim());
  return useQuery<
    Array<{
      reviewer_email: string | null;
      reviewer_name: string | null;
      overall_rating: number | null;
      quantitative_issues: string | null;
      reviewer_notes: string | null;
      turn_flags: string | null;
      created_at: string;
    }>
  >({
    queryKey: ["existing-reviews", callId ?? null, jobId ?? null, dataset ?? null],
    queryFn: () => fn({ data: { callId: callId ?? null, jobId: jobId ?? null, dataset } }),
    enabled,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
    retryDelay: 1500,
  });
}

