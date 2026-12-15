/** "Last posted X min ago" text; null => "No postings yet". */
export function agoText(iso: string | null, now: number): string {
  if (!iso) return "No postings yet";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "No postings yet";
  const min = Math.max(0, Math.floor((now - t) / 60000));
  if (min < 1) return "Last posted just now";
  if (min < 60) return `Last posted ${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Last posted ${h} h ago`;
  return `Last posted ${Math.floor(h / 24)} d ago`;
}
export function istClock(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour12: false });
}
