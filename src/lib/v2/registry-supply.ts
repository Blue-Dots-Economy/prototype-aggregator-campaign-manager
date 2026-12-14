// Supply and demand (pilot): open positions vs seekers by role, ranked by seekers per opening.
import type { GapLevel } from "@/components/ecosystem/ecosystemHelpers";

export const normRole = (raw: string | null | undefined) =>
  (raw ?? "").toLowerCase().replace(/[^a-z0-9&+]+/g, " ").trim();

const VAGUE = new Set(["helper", "helpers", "other", "others", "any", "general", "misc", "worker", "workers", "labour", "labor", "staff", "job", "jobs", "na", "n", "a"]);
/** A role nobody can recruit against: empty, or only words like helper, other, any. */
export const isVagueRole = (raw: string | null | undefined) => normRole(raw).split(" ").every((w) => !w || VAGUE.has(w));

/** Seekers per opening: under 1 means more openings than people who want the role. */
export function ratioGapLevel(ratio: number): GapLevel {
  if (ratio < 1) return "Supply gap";
  if (ratio < 2) return "Borderline";
  if (ratio < 5) return "Balanced";
  if (ratio < 10) return "Good supply";
  return "Excellent";
}

export type GapJob = { title: string; area: string; current_openings: number; status: "open" | "closed" };
export type GapRow = { key: string; role: string; areas: string[]; openings: number; seekers: number; ratio: number; level: GapLevel; vague: boolean };

export function rankGaps(jobs: GapJob[], seekersByRole: Record<string, number>): GapRow[] {
  const groups = new Map<string, { role: string; areas: Set<string>; openings: number }>();
  for (const j of jobs) {
    if (j.status !== "open" || !(j.current_openings > 0)) continue;
    const key = normRole(j.title);
    const g = groups.get(key) ?? { role: j.title.trim() && j.title.trim() !== "—" ? j.title.trim() : "No role given", areas: new Set<string>(), openings: 0 };
    g.openings += j.current_openings;
    const area = j.area.trim();
    if (area && area !== "—") g.areas.add(area);
    groups.set(key, g);
  }
  return [...groups].map(([key, g]) => {
    const seekers = seekersByRole[key] ?? 0;
    const ratio = seekers / g.openings;
    return { key, role: g.role, areas: [...g.areas].sort(), openings: g.openings, seekers, ratio, level: ratioGapLevel(ratio), vague: isVagueRole(key) };
  }).sort((a, b) => a.ratio - b.ratio || Number(a.vague) - Number(b.vague) || b.openings - a.openings || a.role.localeCompare(b.role));
}

const fmt = (n: number, digits = 0) => n.toLocaleString("en-IN", { maximumFractionDigits: digits });

export function readingLine(rows: GapRow[]): string {
  const top = rows.find((r) => !r.vague) ?? rows[0];
  if (!top) return "No open positions in this source.";
  const where = top.areas.length ? ` in ${top.areas.join(", ")}` : "";
  return `Biggest gap: ${top.role}${where}, ${fmt(top.ratio, 1)} seekers per opening (${fmt(top.seekers)} seekers for ${fmt(top.openings)} open positions).`;
}
