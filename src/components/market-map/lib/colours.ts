/** A token's resolved colour, for Google Maps shapes (they need a real colour, not var()). */
export function tokenColour(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}
