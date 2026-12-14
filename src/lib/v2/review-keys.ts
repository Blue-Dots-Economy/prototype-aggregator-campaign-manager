// Keyboard map for the pilot Call Checker. Shown to the reviewer as a key legend.
export type KeyAction =
  | { type: "play" }
  | { type: "issue"; index: number }
  | { type: "rate-mode" }
  | { type: "rate"; value: number }
  | { type: "submit" }
  | { type: "skip" }
  | { type: "cancel" }
  | null;

/** `ratingMode` is true right after "r": the next digit 1-5 is the rating. */
export function keyAction(key: string, ratingMode: boolean, issueCount: number): KeyAction {
  if (ratingMode) {
    if (/^[1-5]$/.test(key)) return { type: "rate", value: Number(key) };
    return { type: "cancel" };
  }
  if (key === " ") return { type: "play" };
  if (key === "Enter") return { type: "submit" };
  if (key === "s" || key === "S") return { type: "skip" };
  if (key === "r" || key === "R") return { type: "rate-mode" };
  if (key === "Escape") return { type: "cancel" };
  if (/^[0-9]$/.test(key)) {
    const index = key === "0" ? 9 : Number(key) - 1;
    return index < issueCount ? { type: "issue", index } : null;
  }
  return null;
}
