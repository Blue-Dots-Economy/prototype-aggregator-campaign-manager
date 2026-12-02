// Pilot-only participant projection. No source rows leave the server.
export type V2Fields = { total: number; role: number; location: number; experience: number; age: number; education: number };
export type V2Stats = { dots: number; new7d: number; active: number; atRisk: number; inactive: number; strong: number; moderate: number; weak: number; applied: number };
export type V2Mode = { stats: V2Stats; fields: V2Fields };
export type V2Modes = { live: V2Mode; combined: V2Mode };
export type V2Profile = { item_id: string; created_by: string; created_at: string | null; lifecycle_status: string | null; role_wanted_raw: string | null; age_masked: string | null; education_category: string | null; work_experience: string | null; is_default_geo: boolean | null };
export type V2User = { id: string; created_at: string; domains: string[] | null; onboarded_by_org_id: string | null; onboarded_via: string | null };
export type V2Apply = { source_item_owner: string; created_at: string };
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
export function aggregateV2Seekers(users: V2User[], profiles: V2Profile[], applies: V2Apply[], coordIds: string[], scope: { from?: string | null; to?: string | null; source?: string | null }, now = Date.now()) {
  const byCoord: Record<string, V2Modes> = Object.fromEntries(coordIds.map(id => [id, emptyV2Modes()]));
  const byUser = new Map<string, V2Profile[]>();
  for (const p of profiles) { const ps = byUser.get(p.created_by) ?? []; ps.push(p); byUser.set(p.created_by, ps); }
  const latest = new Map<string, number>();
  for (const a of applies) latest.set(a.source_item_owner, Math.max(latest.get(a.source_item_owner) ?? 0, Date.parse(a.created_at) || 0));
  const inWindow = (date: string | null) => (!scope.from || Date.parse(date ?? '') >= Date.parse(scope.from)) && (!scope.to || Date.parse(date ?? '') < Date.parse(scope.to));
  const sourceOf = (s: string | null) => s === 'link' ? 'qr' : s === 'jobstack_migration' ? 'bulk' : s;
  const DAY = 86400000;
  for (const u of users) {
    const c = u.onboarded_by_org_id ? byCoord[u.onboarded_by_org_id] : undefined;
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
