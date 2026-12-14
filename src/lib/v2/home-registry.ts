// Pure helpers for the registry counts on Home and the city pages.

const IST = "+05:30";
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** IST calendar days from..to as an inclusive start and exclusive end, in UTC ISO. */
export function istBounds(from: string, to: string): { gte: string; lt: string } {
  return { gte: new Date(`${from}T00:00:00${IST}`).toISOString(), lt: new Date(`${nextDay(to)}T00:00:00${IST}`).toISOString() };
}

export type RegistryCounts = {
  /** Live seeker profiles at the end of the period and at the end of the previous one. */
  liveSeekers: number; liveSeekersPrev: number; draftSeekers: number;
  liveJobs: number; liveJobsPrev: number; draftJobs: number;
  /** Apply actions created in the period / previous period. */
  applications: number; applicationsPrev: number;
};
export type RegistryBrief = { asOf: string; cities: Record<"UP" | "KA", { ok: true; counts: RegistryCounts } | { ok: false; error: string }> };
