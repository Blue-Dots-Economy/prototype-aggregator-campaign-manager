// Server-side whitelist for review submissions. Names match ISSUE_OPTIONS in routes/review_.$callId.tsx.
export const REVIEW_ISSUE_IDS = [
  "Latency Issue",
  "Flow Broken",
  "Data Not Capturing",
  "Transcript Issue",
  "Hallucinating",
  "Wrong Language",
  "API Failing",
  "Irrelevant Job Shared",
  "Weak Introduction",
  "No Issues",
] as const;

const KNOWN = new Set<string>(REVIEW_ISSUE_IDS);

/** Returns a reason string when the review fields are not acceptable, else null. */
export function checkReviewFields(r: {
  overall_rating?: number | null;
  quantitative_issues?: string | null;
  reviewer_notes?: string | null;
}): string | null {
  const rating = r.overall_rating;
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return "Rating must be a whole number from 1 to 5.";
  }
  const issues = String(r.quantitative_issues ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const unknown = issues.find((i) => !KNOWN.has(i));
  if (unknown) return `Unknown issue: ${unknown}`;
  if (String(r.reviewer_notes ?? "").length > 500) return "Notes can be at most 500 characters.";
  return null;
}

/** Hubli-Dharwad call rows live in the KA project; everything else in the default one. */
export function callRowsRegion(cityCampaign: string | null | undefined): "KA" | undefined {
  return cityCampaign === "Hubli-Dharwad" ? "KA" : undefined;
}
