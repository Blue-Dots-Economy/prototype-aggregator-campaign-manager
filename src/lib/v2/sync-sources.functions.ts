import { createServerFn } from "@tanstack/react-start";
import type { SyncSource } from "./sync-freshness";

type Db = ReturnType<typeof import("../db.server").sbFor>;

async function latestDay(db: Db, program: string): Promise<string | null> {
  const { data, error } = await db.from("call_rows").select("campaign_date").eq("program", program)
    .not("campaign_date", "is", null).order("campaign_date", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0]?.campaign_date as string | null | undefined)?.slice(0, 10) ?? null;
}

const failed = (base: SyncSource, error: unknown): SyncSource =>
  ({ ...base, note: `Could not read: ${error instanceof Error ? error.message.slice(0, 120) : "unknown error"}` });

/** Read-only: when each data source was last updated, its rows and its newest data day. Pilot only. */
export const fetchSyncSources = createServerFn({ method: "GET" })
  .handler(async (): Promise<SyncSource[]> => {
    const { requirePilot } = await import("../write-auth.server"); await requirePilot();
    const { sbFor, sbForRead } = await import("../db.server");
    const istDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));

    const raya = async (): Promise<SyncSource> => {
      const base: SyncSource = { key: "raya", label: "Raya calls (local copy)", at: null, rows: null, latestDay: null,
        feeds: "Calls overview, Call Scorecard, batch view, Bot Doctor, Call Planner" };
      try {
        const { loadRayaSyncDashboard } = await import("../raya-sync.server");
        const d = await loadRayaSyncDashboard() as { lastSuccess: string | null; callsTotal: number; agents: { last_call_at: string | null }[] };
        const last = (d.agents ?? []).map((a) => a.last_call_at).filter((v): v is string => !!v).sort().at(-1);
        return { ...base, at: d.lastSuccess, rows: Number(d.callsTotal ?? 0), latestDay: last ? istDay(last) : null,
          note: d.lastSuccess && !Number(d.callsTotal) ? "Sync runs, but Raya returns 0 calls for every registered bot." : undefined };
      } catch (e) { return failed(base, e); }
    };

    const snapshot = async (program: "kkb" | "dkb"): Promise<SyncSource> => {
      const base: SyncSource = { key: program, label: `${program.toUpperCase()} call sheet snapshot`, at: null, rows: null, latestDay: null,
        feeds: "Campaign overview, completed campaigns, campaign detail, Call Checker" };
      try {
        const db = sbFor(program);
        const [state, day] = await Promise.all([
          db.from("program_sync_state").select("last_synced_at,row_count,last_error").eq("program", program).maybeSingle(),
          latestDay(db, program),
        ]);
        if (state.error) throw new Error(state.error.message);
        return { ...base, at: (state.data?.last_synced_at as string | null) ?? null, rows: state.data ? Number(state.data.row_count ?? 0) : null,
          latestDay: day, note: state.data?.last_error ? `Last sync error: ${String(state.data.last_error).slice(0, 120)}` : undefined };
      } catch (e) { return failed(base, e); }
    };

    const ka = async (): Promise<SyncSource> => {
      const base: SyncSource = { key: "ka", label: "KKB Hubli-Dharwad (KA project)", at: null, rows: null, latestDay: null, live: true,
        feeds: "Hubli-Dharwad campaign pages" };
      if (!process.env.KA_SUPABASE_SERVICE_ROLE_KEY) return { ...base, note: "KA project is not configured on this server." };
      try {
        const db = sbForRead("kkb", "KA");
        const [{ count, error }, day] = await Promise.all([
          db.from("call_rows").select("call_id", { count: "exact", head: true }).eq("program", "kkb"),
          latestDay(db, "kkb"),
        ]);
        if (error) throw new Error(error.message);
        return { ...base, rows: count ?? null, latestDay: day };
      } catch (e) { return failed(base, e); }
    };

    const live: SyncSource[] = [
      { key: "raya-live", label: "Live Raya API", at: null, rows: null, latestDay: null, live: true, feeds: "Live campaign cards, Campaign Launcher" },
      { key: "ecosystem", label: "Ecosystem sheets", at: null, rows: null, latestDay: null, live: true, feeds: "Supply and demand" },
      { key: "registry", label: "My Bluedots source database", at: null, rows: null, latestDay: null, live: true, feeds: "My Bluedots" },
    ];
    return [...await Promise.all([raya(), snapshot("kkb"), snapshot("dkb"), ka()]), ...live];
  });
