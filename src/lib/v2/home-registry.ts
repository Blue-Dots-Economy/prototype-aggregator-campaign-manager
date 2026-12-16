// Pure helpers for the registry counts on Home and the city pages.

const IST = "+05:30";
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** IST calendar days from..to as an inclusive start and exclusive end, in UTC ISO. */
export function istBounds(from: string, to: string): { gte: string; lt: string } {
  return { gte: new Date(`${from}T00:00:00${IST}`).toISOString(), lt: new Date(`${nextDay(to)}T00:00:00${IST}`).toISOString() };
}

export type RegistryCounts = {
  /** People (distinct created_by) with a live profile at the end of the period / previous period; draftSeekers = people with only draft profiles. */
  liveSeekers: number; liveSeekersPrev: number; draftSeekers: number;
  liveJobs: number; liveJobsPrev: number; draftJobs: number;
  /** Apply actions created in the period / previous period. */
  applications: number; applicationsPrev: number;
};
export type RegistryBrief = { asOf: string; cities: Record<"UP" | "KA", { ok: true; counts: RegistryCounts } | { ok: false; error: string }> };

export type SeekerProfileRow = { created_by: string; lifecycle_status: string | null; created_at: string | null };

/** Counts people, not profile rows, so Home matches My Blue Dots and Supply and demand (one person can hold several profiles). */
export function seekerPeople(rows: SeekerProfileRow[], lt: string, prevLt: string): { live: number; livePrev: number; draft: number } {
  const live = new Set<string>(), livePrev = new Set<string>(), draft = new Set<string>();
  for (const r of rows) {
    if (!r.created_at || r.created_at >= lt) continue;
    if (r.lifecycle_status === "live") { live.add(r.created_by); if (r.created_at < prevLt) livePrev.add(r.created_by); }
    else if (r.lifecycle_status === "draft") draft.add(r.created_by);
  }
  for (const id of live) draft.delete(id);
  return { live: live.size, livePrev: livePrev.size, draft: draft.size };
}
