// Call Planner (Tonight) pure helpers: the IST cut-off countdown and the rest-rule tally.

/** Time left until `hhmm` IST on `day`. Ticks to seconds in the last minute. */
export function timeLeft(day: string, hhmm: string, nowMs: number): { passed: boolean; text: string } {
  const left = Date.parse(`${day}T${hhmm}:00+05:30`) - nowMs;
  if (!(left > 0)) return { passed: true, text: "passed" };
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  if (h > 0) return { passed: false, text: `${h} h ${m} m left` };
  if (m > 0) return { passed: false, text: `${m} m left` };
  return { passed: false, text: `${Math.ceil(left / 1000)} s left` };
}

/** "Left out" reasons that come from the rest rules (status, do-not-call, recent list, holdout). */
const REST_REASONS = ["Not callable", "Do not call", "On a recent Autopilot list", "Held out (sample)"];

export function restRulesApplied(items: { leftOut: Record<string, number> }[]): { total: number; parts: [string, number][] } {
  const sums = new Map<string, number>();
  for (const item of items) {
    for (const reason of REST_REASONS) {
      const n = item.leftOut[reason] ?? 0;
      if (n > 0) sums.set(reason, (sums.get(reason) ?? 0) + n);
    }
  }
  const parts = [...sums].sort((a, b) => b[1] - a[1]);
  return { total: parts.reduce((s, [, n]) => s + n, 0), parts };
}
