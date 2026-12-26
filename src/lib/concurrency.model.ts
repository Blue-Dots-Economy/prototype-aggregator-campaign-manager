export const ACTIVE_BATCH_STATUSES = new Set([
  "running", "scheduled", "processing", "in_progress", "in progress", "active",
  "queued", "pending", "started", "live",
  "stopping", // calls still in flight, so the slots are still used
]);

export function pickBatchConcurrency(item: Record<string, unknown> | null | undefined): number {
  const schedule = item?.["schedule"] as Record<string, unknown> | undefined;
  const settings = item?.["settings"] as Record<string, unknown> | undefined;
  const value = item?.["concurrency"] ?? item?.["max_concurrency"] ?? item?.["parallel_calls"]
    ?? item?.["parallelCalls"] ?? schedule?.["concurrency"] ?? settings?.["concurrency"] ?? 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}
