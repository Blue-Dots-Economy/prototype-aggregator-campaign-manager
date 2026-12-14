// My Blue Dots (pilot): live vs draft, completeness per coordinator and per set of 50.
import { profileChecks, type V2Fields, type V2Profile } from "@/lib/bluedots-v2.model";

const FIELD_KEYS = ["role", "location", "experience", "age", "education"] as const;

/** Share of the five profile fields filled, over every profile counted, 0-100. */
export function completenessPct(f: V2Fields): number | null {
  if (!f.total) return null;
  return Math.round((FIELD_KEYS.reduce((s, k) => s + f[k], 0) / (f.total * FIELD_KEYS.length)) * 100);
}

/** Live = has a live profile; draft = only draft profiles (a pipeline line, not seekers). */
export function liveAndDraft(m: { live: { stats: { dots: number } }; combined: { stats: { dots: number } } }) {
  return { live: m.live.stats.dots, draft: m.combined.stats.dots - m.live.stats.dots };
}

export type SetUser = { id: string; created_at: string; onboarded_by_org_id: string | null };
export type SetProfile = Omit<V2Profile, "item_id" | "created_at">;
export type CompletenessSet = { n: number; pct: number };
export const SET_SIZE = 50;

/** Per coordinator: live seekers in join order, cut into sets of 50, each with the average completeness of its seekers' best live profile. */
export function completenessSets(users: SetUser[], profiles: SetProfile[]): Record<string, CompletenessSet[]> {
  const best = new Map<string, number>();
  for (const p of profiles) {
    if (p.lifecycle_status !== "live") continue;
    const filled = Object.values(profileChecks(p)).filter(Boolean).length;
    best.set(p.created_by, Math.max(best.get(p.created_by) ?? 0, filled));
  }
  const byCoord = new Map<string, { at: number; id: string; filled: number }[]>();
  for (const u of users) {
    const filled = best.get(u.id);
    if (filled === undefined) continue;
    const key = u.onboarded_by_org_id || "unattributed";
    const list = byCoord.get(key) ?? [];
    list.push({ at: Date.parse(u.created_at) || 0, id: u.id, filled });
    byCoord.set(key, list);
  }
  const out: Record<string, CompletenessSet[]> = {};
  for (const [key, list] of byCoord) {
    list.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
    const sets: CompletenessSet[] = [];
    for (let i = 0; i < list.length; i += SET_SIZE) {
      const chunk = list.slice(i, i + SET_SIZE);
      sets.push({ n: chunk.length, pct: Math.round((chunk.reduce((s, x) => s + x.filled, 0) / (chunk.length * FIELD_KEYS.length)) * 100) });
    }
    out[key] = sets;
  }
  return out;
}
