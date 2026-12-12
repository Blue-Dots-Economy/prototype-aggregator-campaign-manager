import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { fetchV2SyncStatus } from "@/lib/campaign-v2.functions";
import type { ProgramId } from "@/programs/registry";

function ago(iso: string): string {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** Campaign Overview pilot: header freshness from a cheap sync-state read. */
export function PilotSyncLabel({ programId, syncing }: { programId: ProgramId; syncing: boolean }) {
  const fn = useServerFn(fetchV2SyncStatus);
  const q = useQuery({
    queryKey: ["v2-sync-status", programId],
    queryFn: () => fn({ data: { program: programId } }),
    staleTime: 60_000,
    retry: 1,
  });
  const last = q.data?.lastSyncedAt ?? null;
  const stale = last ? Date.now() - new Date(last).getTime() > 60 * 60_000 : false;
  const baseLabel = syncing ? "Updating…" : q.isLoading ? "Updated …" : q.isError ? "Updated: unavailable" : last ? `Updated ${ago(last)}` : "Never synced";
  const label = !syncing && q.data?.syncIncomplete ? `${baseLabel} · incomplete` : baseLabel;
  const lines = [
    last ? `Call data last refreshed: ${new Date(last).toLocaleString()}` : "No refresh timestamp recorded; this does not establish that call data is absent.",
    ...(q.data?.syncIncomplete ? ["The latest pipeline refresh is incomplete; some source rows may be missing."] : []),
    ...(q.data?.connections ?? []).map((c) => `· ${c.name} (${c.channel}): sheet ${c.lastSyncedAt ? `last read ${new Date(c.lastSyncedAt).toLocaleString()}` : "never read"}`),
  ];
  return (
    <span className={`text-xs ${!syncing && stale ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`} title={lines.join("\n")}>
      {label}
    </span>
  );
}
