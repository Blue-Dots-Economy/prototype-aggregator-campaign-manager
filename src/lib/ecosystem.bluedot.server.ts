// Server-only. Loads the Ecosystem View from Palak's Blue Dots Supabase
// (a separate external project, schema `bluedot`), shaped to EcoPayload.
// Env: ECO_SUPABASE_URL / ECO_SUPABASE_SERVICE_ROLE_KEY. Requires the `bluedot`
// schema to be exposed in that project's PostgREST settings.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { EcoPayload, EcoJob, EcoApplication } from "./ecosystem.server";

function ecoClient(): SupabaseClient | null {
  const url = process.env.ECO_SUPABASE_URL;
  const key = process.env.ECO_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    db: { schema: "bluedot" },
    auth: { persistSession: false, autoRefreshToken: false },
  }) as unknown as SupabaseClient;
}

export function ecoBlueDotsAvailable(): boolean {
  return !!(process.env.ECO_SUPABASE_URL && process.env.ECO_SUPABASE_SERVICE_ROLE_KEY);
}

// Keyset pagination by a unique key column — immune to PostgREST max-rows/offset caps
// (offset/range pagination was being capped on the bluedot views).
async function fetchAllKeyset<T extends Record<string, unknown>>(
  makeBase: () => any,
  keyCol: string,
): Promise<T[]> {
  const out: T[] = [];
  const page = 1000;
  let last: string | null = null;
  for (;;) {
    let q = makeBase().order(keyCol, { ascending: true }).limit(page);
    if (last !== null) q = q.gt(keyCol, last);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < page) break;
    last = String(rows[rows.length - 1][keyCol]);
  }
  return out;
}

const asNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export async function loadEcosystemFromBlueDots(state: string, district: string): Promise<EcoPayload> {
  const sb = ecoClient();
  if (!sb) throw new Error("ECO_SUPABASE env not set");
  const inst = state; // `instance` column === state (KA / UP)

  type JobRow = { item_id: string; employer: string | null; role_raw: string | null; nature_of_job: string | null; positions: number | null; salary_min: number | null; salary_max: number | null; lifecycle_status: string | null; created_at: string | null };
  const jobRows = await fetchAllKeyset<JobRow>(
    () => sb.from("job_postings").select("item_id,employer,role_raw,nature_of_job,positions,salary_min,salary_max,lifecycle_status,created_at").eq("instance", inst),
    "item_id",
  );

  type ActRow = { action_id: string; source_item_id: string | null; target_item_id: string | null; created_at: string | null };
  const actRows = await fetchAllKeyset<ActRow>(
    () => sb.from("item_actions").select("action_id,source_item_id,target_item_id,created_at").eq("instance", inst).eq("action_type", "apply"),
    "action_id",
  );
  const appsByJob = new Map<string, number>();
  for (const a of actRows) {
    if (!a.target_item_id) continue;
    appsByJob.set(a.target_item_id, (appsByJob.get(a.target_item_id) ?? 0) + 1);
  }

  const jobs: EcoJob[] = jobRows.map((r, i) => {
    const status = String(r.lifecycle_status ?? "").toLowerCase();
    return {
      id: r.item_id || `${state}-${i}`,
      title: r.role_raw || "—",
      category: r.nature_of_job || "—",
      sector: r.nature_of_job || "—",
      partial_fit_seekers: 0,
      right_fit_seekers: 0,
      area: "—",
      current_openings: asNum(r.positions),
      applications: appsByJob.get(r.item_id) ?? 0,
      status: (status.includes("closed") || status.includes("filled") || status.includes("archived")) ? "closed" : "open",
      posted_date: r.created_at || "",
      posted_by: r.employer || "—",
      salary_offered: asNum(r.salary_min),
      shortlisted: 0,
      application_pending_from: "",
      recommended_action_provider: "",
      recommended_action_seeker: "",
      contact_name: "",
      contact_phone: "",
      contact_email: "",
      location_district: district,
      location_state: state,
    };
  });

  const applications: EcoApplication[] = actRows.map((a, i) => ({
    id: a.action_id || `${state}-A-${i}`,
    seeker_role: "—",
    location: "",
    job_id: a.target_item_id || "",
    applied_date: a.created_at || "",
  }));

  const { count: profileCount, error: profileError } = await sb
    .from("seeker_profiles")
    .select("*", { count: "exact", head: true })
    .eq("instance", inst);
  if (profileError) throw new Error(profileError.message);
  const profiles = profileCount ?? 0;

  const now = Date.now();
  const buckets = { week: 0, month: 0, older: 0 };
  for (const a of applications) {
    const t = new Date(a.applied_date).getTime();
    if (!Number.isFinite(t)) { buckets.older++; continue; }
    const days = (now - t) / 86400000;
    if (days < 7) buckets.week++;
    else if (days <= 30) buckets.month++;
    else buckets.older++;
  }

  return {
    jobs,
    applications: { total: applications.length, buckets, sample: applications.slice(0, 500) },
    seekerCounts: { profiles, accounts: profiles, orgs: 0 },
    lastSyncedAt: new Date().toISOString(),
    unmapped: [],
    districtUnmapped: false,
  };
}

// Cheap head-only counts for the Live Jobs page (polled every few seconds).
// Reads the Blue Dots registry mirror (bluedot_job_postings, same source as Home), not the ECO project:
// ECO_SUPABASE_URL points at a host that no longer resolves.
export type LiveJobCount = { state: string; total: number; open: number; today: number; lastPostedAt: string | null };
export function istMidnight(now: number): string {
  const istDay = new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
  return `${istDay}T00:00:00+05:30`;
}
async function countLiveJobsFor(inst: string, since: string): Promise<LiveJobCount> {
  // Without its own keys, blueDotsClient("KA") falls back to the UP project and would report a false 0.
  if (inst === "KA" && !(process.env.KA_SUPABASE_URL && process.env.KA_SUPABASE_SERVICE_ROLE_KEY)) throw new Error("KA job source is not configured");
  const { blueDotsClient } = await import("./blue-dots-auth.server");
  const sb = blueDotsClient(inst);
  const head = () => sb.from("bluedot_job_postings").select("item_id", { count: "exact", head: true }).eq("instance", inst);
  const [all, open, today, last] = await Promise.all([
    head(),
    // "Open now" = live, the same rule as Home's live jobs.
    head().eq("lifecycle_status", "live"),
    head().gte("created_at", since),
    sb.from("bluedot_job_postings").select("created_at").eq("instance", inst).not("created_at", "is", null).order("created_at", { ascending: false }).limit(1),
  ]);
  for (const r of [all, open, today, last]) if (r.error) throw new Error(`${inst} job count failed (HTTP ${r.status}) ${r.error.message}`);
  return { state: inst, total: all.count ?? 0, open: open.count ?? 0, today: today.count ?? 0,
    lastPostedAt: (last.data?.[0] as { created_at?: string } | undefined)?.created_at ?? null };
}
/** Counts per state; a state that fails is left out so the other still shows. Throws only if every state fails. */
export async function countLiveJobs(states: string[]): Promise<LiveJobCount[]> {
  const since = istMidnight(Date.now());
  const results = await Promise.allSettled(states.map((inst) => countLiveJobsFor(inst, since)));
  const ok: LiveJobCount[] = [];
  for (const r of results) {
    if (r.status === "fulfilled") ok.push(r.value);
    else console.error("[live-jobs]", r.reason instanceof Error ? r.reason.message : r.reason);
  }
  if (!ok.length) throw new Error("No state could be counted");
  return ok;
}
