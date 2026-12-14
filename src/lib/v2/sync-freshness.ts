// Sync Keeper: how fresh each data source is. Pure rules shared by the status board and any
// page's FreshnessChip (see src/components/v2/ops/useSyncFreshness.ts).

export type SyncSource = {
  key: string;
  label: string;
  /** Last successful sync (ISO), null when never synced or read live. */
  at: string | null;
  /** Rows stored, null when unknown or read live. */
  rows: number | null;
  /** Newest data day in the source (YYYY-MM-DD), null when unknown. */
  latestDay: string | null;
  /** Read live on every visit: no stored copy to go stale. */
  live?: boolean;
  feeds?: string;
  note?: string;
};

export type SourceTone = "ok" | "stale" | "empty" | "never" | "live";

const STALE_DAY_DAYS = 7;
const STALE_SYNC_MS = 24 * 3_600_000;
const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const istDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(ms);

function syncedAgo(ms: number): string {
  const h = Math.floor(ms / 3_600_000);
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`;
}

export function sourceState(s: Pick<SyncSource, "at" | "rows" | "latestDay" | "live">, nowMs: number): { tone: SourceTone; gap: string | null } {
  if (s.rows === 0) return { tone: "empty", gap: "No rows stored" };
  if (s.latestDay) {
    const days = Math.round((Date.parse(istDay(nowMs)) - Date.parse(s.latestDay)) / 86_400_000);
    if (days > STALE_DAY_DAYS) return { tone: "stale", gap: `Newest data is from ${dayFmt.format(Date.parse(s.latestDay))} (${days} days old)` };
  }
  if (s.live) return { tone: "live", gap: null };
  if (!s.at) return { tone: "never", gap: "Never synced" };
  const age = nowMs - Date.parse(s.at);
  if (age > STALE_SYNC_MS) return { tone: "stale", gap: `Last synced ${syncedAgo(age)}` };
  return { tone: "ok", gap: null };
}

/** FreshnessChip input: stored sources only (live ones never go stale), optionally by key. */
export function chipSources(sources: SyncSource[], keys?: string[]): { label: string; at: string | null }[] {
  return sources
    .filter((s) => !s.live && (!keys || keys.includes(s.key)))
    .map((s) => ({ label: s.label, at: s.at }));
}
