// Campaign Overview pilot (V2): additive, read-only. Never writes sync state or call rows.
import { requireV2Pilot } from "./bluedots-v2.server";

export type V2SyncConnection = { name: string; channel: string; lastSyncedAt: string | null; rowCount: number };
export type V2SyncStatus = { lastSyncedAt: string | null; status: string; rowCount: number; syncIncomplete: boolean; connections: V2SyncConnection[] };

/** Cheap freshness read for the header — avoids the heavy all-time aggregate the header otherwise waits on. */
export async function loadV2SyncStatus(program: "kkb" | "dkb"): Promise<V2SyncStatus> {
  await requireV2Pilot("UP");
  const { sbFor } = await import("./db.server");
  const db = sbFor(program);
  const [st, cx] = await Promise.all([
    db.from("program_sync_state").select("last_synced_at, status, row_count, last_error").eq("program", program).maybeSingle(),
    db.from("sheet_connections").select("name, channel, last_synced_at, row_count").eq("program", program).limit(20),
  ]);
  if (st.error) throw new Error("Sync status unavailable");
  return {
    lastSyncedAt: (st.data?.last_synced_at as string | null) ?? null,
    status: String(st.data?.status ?? "unknown"),
    rowCount: Number(st.data?.row_count ?? 0),
    syncIncomplete: !!st.data?.last_error,
    connections: (cx.data ?? []).map((c) => ({
      name: String(c.name ?? "Sheet"),
      channel: String(c.channel ?? "outbound"),
      lastSyncedAt: (c.last_synced_at as string | null) ?? null,
      rowCount: Number(c.row_count ?? 0),
    })),
  };
}
