// Account-wide concurrency budget across all Raya batches.
// Raya gives ONE pool (default 20) shared by every agent / program.

import { createServerFn } from "@tanstack/react-start";

export const CONCURRENCY_CAP_DEFAULT = 20;

export const getConcurrencyUsage = createServerFn({ method: "GET" })
  .inputValidator((d: { cap?: number; fresh?: boolean }) => d ?? {})
  .handler(async ({ data }) => {
    const { requireSessionRead } = await import("./write-auth.server");
    await requireSessionRead();
    // Whole number 1-100: the cache is keyed by cap, so an unbounded value could bypass it and grow memory.
    const cap = Number.isFinite(data?.cap) && (data!.cap as number) >= 1
      ? Math.min(100, Math.floor(data!.cap as number))
      : CONCURRENCY_CAP_DEFAULT;
    const { readConcurrencyUsage, readConcurrencyUsageCached } = await import("./concurrency-usage.server");
    // The launch page asks for fresh numbers; the top-bar chip can share a recent read.
    return data?.fresh ? readConcurrencyUsage(cap) : readConcurrencyUsageCached(cap);
  });
