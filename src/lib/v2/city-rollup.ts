// The two cities the app has data for, and per-city rollups of bot and job numbers.
import { sumAgents } from "@/lib/results.model";
import type { ResultsCity } from "@/lib/results-cities";
import type { ResultsAgent, ResultsMetrics } from "@/lib/results.types";
import { answeredCalls } from "./bots-funnel";

export type CitySlug = "ghaziabad" | "hubli-dharwad";
export type City = { slug: CitySlug; code: ResultsCity; instance: "UP" | "KA"; label: string; state: string; district: string; other: CitySlug };

export const CITIES: Record<CitySlug, City> = {
  ghaziabad: { slug: "ghaziabad", code: "gzb", instance: "UP", label: "Ghaziabad", state: "UP", district: "Ghaziabad", other: "hubli-dharwad" },
  "hubli-dharwad": { slug: "hubli-dharwad", code: "hubli", instance: "KA", label: "Hubli-Dharwad", state: "KA", district: "Hubli", other: "ghaziabad" },
};

export const cityBySlug = (slug: string): City | null => (slug in CITIES ? CITIES[slug as CitySlug] : null);
export const cityByCode = (code: ResultsCity | null | undefined): City | null =>
  Object.values(CITIES).find((c) => c.code === code) ?? null;

type ProgramRollup = { calls: number; answered: number; metrics: ResultsMetrics };
export type CityCalls = { calls: number; answered: number; applied: number; bots: number; kkb: ProgramRollup; dkb: ProgramRollup };

/** One city's bots added up. `voicemail` is connected calls that reached voicemail, by agent id. */
export function cityCalls(agents: ResultsAgent[], voicemail: Record<string, number>, code: ResultsCity): CityCalls {
  const mine = agents.filter((a) => a.city === code);
  const roll = (list: ResultsAgent[]): ProgramRollup => ({
    calls: list.reduce((s, a) => s + a.calls, 0),
    answered: list.reduce((s, a) => s + answeredCalls(a.connected, voicemail[a.agent_id] ?? 0), 0),
    metrics: sumAgents(list),
  });
  const kkb = roll(mine.filter((a) => a.program === "kkb"));
  const dkb = roll(mine.filter((a) => a.program === "dkb"));
  return { calls: kkb.calls + dkb.calls, answered: kkb.answered + dkb.answered, applied: kkb.metrics.applied, bots: mine.length, kkb, dkb };
}

export type GapLevel = "Supply gap" | "Borderline" | "Balanced" | "Good supply";
/** Glossary eco-gap: more than 4 = supply gap; 2 to 4 borderline; 1 balanced; 0 or less good supply. */
export const gapLevel = (gap: number): GapLevel => (gap > 4 ? "Supply gap" : gap >= 2 ? "Borderline" : gap >= 1 ? "Balanced" : "Good supply");

export type RoleRow = { role: string; jobs: number; openings: number; applications: number; gap: number; level: GapLevel };
/** Open jobs added up by role (case and spaces ignored), biggest gap first. */
export function supplyByRole(jobs: { title: string; current_openings: number; applications: number; status: string }[]): RoleRow[] {
  const byRole = new Map<string, RoleRow>();
  for (const j of jobs) {
    if (j.status !== "open") continue;
    const role = j.title.trim();
    if (!role || role === "—") continue;
    const key = role.toLowerCase();
    const row = byRole.get(key) ?? { role, jobs: 0, openings: 0, applications: 0, gap: 0, level: "Good supply" as GapLevel };
    row.jobs++; row.openings += j.current_openings; row.applications += j.applications;
    byRole.set(key, row);
  }
  return [...byRole.values()]
    .map((r) => ({ ...r, gap: r.openings - r.applications, level: gapLevel(r.openings - r.applications) }))
    .sort((a, b) => b.gap - a.gap || b.openings - a.openings);
}
