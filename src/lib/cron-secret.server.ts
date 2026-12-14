import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

/** Reject unequal lengths before comparing secret bytes in constant time. */
export function matchesCronSecret(actual: string | null, expected: string): boolean {
  const a = Buffer.from(actual ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type CronJob = "raya_sync" | "bot_doctor" | "autopilot" | "sync_snapshots";
type JobSpec = { env: string; header: string; bearer: boolean; label: string };
const JOBS: Record<CronJob, JobSpec> = {
  raya_sync: { env: "RAYA_SYNC_SECRET", header: "x-sync-secret", bearer: false, label: "Raya sync" },
  bot_doctor: { env: "BOT_DOCTOR_SECRET", header: "x-cron-secret", bearer: false, label: "Bot Doctor scheduler" },
  autopilot: { env: "AUTOPILOT_SECRET", header: "authorization", bearer: true, label: "Autopilot" },
  sync_snapshots: { env: "SYNC_CRON_SECRET", header: "x-sync-secret", bearer: false, label: "Snapshot sync" },
};

/** Loads a job's database-held key; null when unavailable. Never logs the value. */
export type CronKeyLoader = (job: CronJob) => Promise<string | null>;

const TTL_MS = 5 * 60_000;
const cache = new Map<CronJob, { value: string; at: number }>();
export function clearCronKeyCache(): void { cache.clear(); }

export const loadDatabaseCronKey: CronKeyLoader = async (job) => {
  const hit = cache.get(job);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) return null;
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.rpc("get_cron_secret", { p_job: job });
    if (error || typeof data !== "string" || !data) return null;
    cache.set(job, { value: data, at: Date.now() });
    return data;
  } catch {
    return null;
  }
};

/** One check for every scheduler route: database key or (when set) the legacy env secret. Fails closed. */
export async function cronRequestRejection(request: Request, job: CronJob, load: CronKeyLoader = loadDatabaseCronKey): Promise<Response | null> {
  const spec = JOBS[job];
  const candidates = [await load(job), process.env[spec.env] || null].filter((v): v is string => !!v);
  if (candidates.length === 0) return Response.json({ ok: false, error: `${spec.label} is not configured` }, { status: 503 });
  const actual = request.headers.get(spec.header);
  // Evaluate every candidate so timing does not reveal which source matched.
  const ok = candidates.map((s) => matchesCronSecret(actual, spec.bearer ? `Bearer ${s}` : s)).some(Boolean);
  return ok ? null : Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
}

export function snapshotSecretRejection(request: Request, load?: CronKeyLoader): Promise<Response | null> {
  return cronRequestRejection(request, "sync_snapshots", load);
}
