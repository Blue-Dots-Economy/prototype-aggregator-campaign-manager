/** Call outcomes with nothing to review (no conversation took place). Compared trimmed and lower-cased. */
export const NON_REVIEWABLE_OUTCOMES = new Set([
  "unanswered", "no answer", "pending", "failure", "not dialled (batch incomplete)", "dialing",
  "failed", "not answered", "busy",
]);
