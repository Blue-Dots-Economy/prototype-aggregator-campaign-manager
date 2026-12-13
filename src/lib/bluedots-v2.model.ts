// Pilot-only participant projection. No source rows leave the server.
export type V2Fields = { total: number; role: number; location: number; experience: number; age: number; education: number };
export type V2Stats = { dots: number; new7d: number; active: number; atRisk: number; inactive: number; strong: number; moderate: number; weak: number; applied: number };
export type V2Mode = { stats: V2Stats; fields: V2Fields };
export type V2Modes = { live: V2Mode; combined: V2Mode };
export type V2Profile = { item_id: string; created_by: string; created_at: string | null; lifecycle_status: string | null; role_wanted_raw: string | null; age_masked: string | null; education_category: string | null; work_experience: string | null; is_default_geo: boolean | null };
export type V2User = { id: string; created_at: string; domains: string[] | null; onboarded_by_org_id: string | null; onboarded_via: string | null };
export type V2Apply = { source_item_owner: string; created_at: string };
export type V2Period = "all" | "today" | "yesterday" | "last_15_days" | "this_week" | "last_week" | "this_month" | "last_month" | "month_before_last" | `month:${string}` | `custom:${string}`;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const istStart = (year: number, month: number, day: number) => Date.UTC(year, month, day) - IST_OFFSET_MS;
export const istDateKey = (now: number) => new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);

/** IST calendar windows: inclusive from, exclusive to. Current periods end at the read time. */
export function v2TimeWindow(key: V2Period, now: number): [number, number] | null {
  if (key === "all") return null;
  const ist = new Date(now + IST_OFFSET_MS);
  const year = ist.getUTCFullYear(), month = ist.getUTCMonth(), day = ist.getUTCDate();
  const today = istStart(year, month, day);
  const dow = (ist.getUTCDay() + 6) % 7;
  const week = today - dow * DAY_MS;
  const thisMonth = istStart(year, month, 1);
  if (key === "today") return [today, now];
  if (key === "yesterday") return [today - DAY_MS, today];
  if (key === "last_15_days") return [today - 14 * DAY_MS, now];
  if (key === "this_week") return [week, now];
  if (key === "last_week") return [week - 7 * DAY_MS, week];
  if (key === "this_month") return [thisMonth, now];
  if (key === "last_month") return [istStart(year, month - 1, 1), thisMonth];
  if (key === "month_before_last") return [istStart(year, month - 2, 1), istStart(year, month - 1, 1)];
  const custom = /^custom:(\d{4})-(\d{2})-(\d{2}):(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (custom) {
    const [y1, m1, d1, y2, m2, d2] = custom.slice(1).map(Number) as [number, number, number, number, number, number];
    const from = istStart(y1, m1 - 1, d1), to = istStart(y2, m2 - 1, d2 + 1);
    return from < to ? [from, to] : null;
  }
  const match = /^month:(\d{4})-(\d{2})$/.exec(key);
  if (!match) return null;
  const y = Number(match[1]), m = Number(match[2]);
  if (m < 1 || m > 12) return null;
  return [istStart(y, m - 1, 1), istStart(y, m, 1)];
}

export function v2TimeRange(key: V2Period, now: number): { from: string | null; to: string | null } {
  const window = v2TimeWindow(key, now);
  return window ? { from: new Date(window[0]).toISOString(), to: new Date(window[1]).toISOString() } : { from: null, to: null };
}

/** Twelve complete IST calendar months, newest first. */
export function v2MonthOptions(now: number): { value: V2Period; label: string }[] {
  const ist = new Date(now + IST_OFFSET_MS);
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - index - 1, 1));
    const value = `month:${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}` as V2Period;
    return { value, label: date.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) };
  });
}

export const emptyV2Fields = (): V2Fields => ({ total: 0, role: 0, location: 0, experience: 0, age: 0, education: 0 });
const emptyMode = (): V2Mode => ({ stats: { dots: 0, new7d: 0, active: 0, atRisk: 0, inactive: 0, strong: 0, moderate: 0, weak: 0, applied: 0 }, fields: emptyV2Fields() });
export const emptyV2Modes = (): V2Modes => ({ live: emptyMode(), combined: emptyMode() });
export function profileChecks(p: Omit<V2Profile, 'item_id' | 'created_at'>) {
  const role = (p.role_wanted_raw ?? '').trim();
  return { role: !!role && role.toLowerCase() !== 'any', location: p.is_default_geo === false, experience: !!(p.work_experience ?? '').trim(), age: !!(p.age_masked ?? '').trim(), education: !!(p.education_category ?? '').trim() };
}
export function addV2Profile(f: V2Fields, p: Omit<V2Profile, 'item_id' | 'created_at'>) {
  f.total++;
  for (const [key, filled] of Object.entries(profileChecks(p))) if (filled) f[key as Exclude<keyof V2Fields, 'total'>]++;
}
export function v2DateInScope(date: string | null, scope: { from?: string | null; to?: string | null }) {
  const time = Date.parse(date ?? "");
  return (!scope.from || time >= Date.parse(scope.from)) && (!scope.to || time < Date.parse(scope.to));
}

export function aggregateV2Seekers(users: V2User[], profiles: V2Profile[], applies: V2Apply[], coordIds: string[], scope: { from?: string | null; to?: string | null; source?: string | null }, now = Date.now()) {
  const byCoord: Record<string, V2Modes> = Object.fromEntries(coordIds.map(id => [id, emptyV2Modes()]));
  const byUser = new Map<string, V2Profile[]>();
  for (const p of profiles) { const ps = byUser.get(p.created_by) ?? []; ps.push(p); byUser.set(p.created_by, ps); }
  const latest = new Map<string, number>();
  for (const a of applies) latest.set(a.source_item_owner, Math.max(latest.get(a.source_item_owner) ?? 0, Date.parse(a.created_at) || 0));
  const inWindow = (date: string | null) => v2DateInScope(date, scope);
  const sourceOf = (s: string | null) => s === 'link' ? 'qr' : s === 'jobstack_migration' ? 'bulk' : s;
  const DAY = 86400000;
  for (const u of users) {
    const c = byCoord[u.onboarded_by_org_id || 'unattributed'];
    if (!c || !(u.domains ?? []).includes('seeker') || !inWindow(u.created_at) || (scope.source && sourceOf(u.onboarded_via) !== scope.source)) continue;
    const ps = byUser.get(u.id) ?? [];
    for (const mode of ['live', 'combined'] as const) {
      const selected = ps.filter(p => p.lifecycle_status === 'live' || (mode === 'combined' && p.lifecycle_status === 'draft'));
      if (!selected.length) continue; // paused/retired/no-profile users remain Other, outside both modes
      const { stats, fields } = c[mode];
      stats.dots++;
      const last = latest.get(u.id) ?? 0;
      const life = Date.parse(u.created_at) >= now - 7 * DAY ? 'new7d' : last >= now - 30 * DAY ? 'active' : last >= now - 90 * DAY ? 'atRisk' : 'inactive';
      stats[life]++;
      if (last) stats.applied++;
      // One signal per participant: the most complete eligible profile, with deterministic tie-break.
      const best = [...selected].sort((a, b) => Object.values(profileChecks(b)).filter(Boolean).length - Object.values(profileChecks(a)).filter(Boolean).length || a.item_id.localeCompare(b.item_id))[0];
      if (best) { const f = profileChecks(best); stats[f.role && f.location && f.age && f.experience && f.education ? 'strong' : f.role && f.location && f.age ? 'moderate' : 'weak']++; }
      for (const p of selected) addV2Profile(fields, p);
    }
  }
  const totals = emptyV2Modes();
  for (const c of Object.values(byCoord)) for (const mode of ['live', 'combined'] as const) {
    for (const key of Object.keys(totals[mode].stats) as (keyof V2Stats)[]) totals[mode].stats[key] += c[mode].stats[key];
    for (const key of Object.keys(totals[mode].fields) as (keyof V2Fields)[]) totals[mode].fields[key] += c[mode].fields[key];
  }
  return { totals, byCoord };
}
