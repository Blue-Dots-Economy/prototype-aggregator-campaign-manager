// Call Checker queue for the pilot: fetch call_rows in small pages instead of the whole table,
// newest page first, and hand out the next call nobody has reviewed yet.
import { getReviewKey } from "@/lib/review-ui";

// Same list the review hub hides: calls with nothing to listen to.
const NON_REVIEWABLE = new Set(["unanswered", "no answer", "pending", "failure", "not dialled (batch incomplete)", "dialing"]);

export function isReviewable(row: { call_outcome?: string }): boolean {
  return !NON_REVIEWABLE.has(String(row.call_outcome ?? "").trim().toLowerCase());
}

/** Page windows over `total` rows ordered by id, from the last (newest) page back to the first. */
export function queuePages(total: number, size: number): Array<{ offset: number; limit: number }> {
  const pages: Array<{ offset: number; limit: number }> = [];
  for (let end = total; end > 0; end -= size) {
    const offset = Math.max(0, end - size);
    pages.push({ offset, limit: end - offset });
  }
  return pages;
}

/** Newest reviewable call in one page that is neither reviewed nor passed this session. */
export function pickNext<T extends { call_id?: string; job_id?: string; call_outcome?: string }>(
  rows: T[],
  reviewed: Set<string>,
  passed: Set<string>,
): T | undefined {
  for (let i = rows.length - 1; i >= 0; i--) {
    const key = getReviewKey(rows[i]);
    if (key && isReviewable(rows[i]) && !reviewed.has(key) && !passed.has(key)) return rows[i];
  }
  return undefined;
}
