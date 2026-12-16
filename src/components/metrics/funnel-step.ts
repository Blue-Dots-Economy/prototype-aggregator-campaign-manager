/** Signed change from one stage to the next, never "-0.0%". Undefined when the step above is empty. */
export function signedPct(value: number, next: number): string | undefined {
  if (value <= 0) return undefined;
  const d = (next / value - 1) * 100;
  if (Math.abs(d) < 0.05) return "0.0%";
  return `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}%`;
}

/** Step text between two funnel stages. A rise is shown as a rise. */
export function stepText(value: number, next: number, label: string): string | undefined {
  const p = signedPct(value, next);
  if (!p) return undefined;
  return next > value && p !== "0.0%" ? `${p} vs step above` : `${p} ${label}`;
}
