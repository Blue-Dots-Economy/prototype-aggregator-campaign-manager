// District dashboard: everything the page computes from the payload. Pure, so the add-up rules are testable.
import type { DistrictPayload } from "./district-dashboard.server";
import { byEnd, inWindow, nextLevel, roleGroup, sortRows, splitOpenings, splitRoles, GZB, NEARBY, ZONES, ZONE_UNKNOWN, type Level, type Place, type Window } from "./district-dashboard.model";

export type Rec = { place: Place; a: number; c: number; q: number };
export type Post = { kind: "post"; rec: Rec; day: string | null; live: boolean; openings: number; flags: number; role: string; id: string };
export type Msme = { kind: "msme"; rec: Rec; day: string | null; firstLive: string | null; id: string };
export type Seeker = { kind: "seeker"; rec: Rec; day: string | null; firstUsable: string | null; id: string; index: number };
export type Profile = { kind: "profile"; rec: Rec; day: string | null; live: boolean; flags: number; role: string; seeker: number };
export type Item = Post | Msme | Seeker | Profile;
export type Model = { data: DistrictPayload; posts: Post[]; msmes: Msme[]; seekers: Seeker[]; profiles: Profile[]; unitByKey: Map<string, number> };
export type Step = { level: Level; key: string };
export type Tab = "jobs" | "seekers";

export function buildModel(data: DistrictPayload): Model {
  const rec = (p: number, a: number, c: number, q: number): Rec => ({ place: data.places[p], a, c, q });
  const role = (i: number) => (i >= 0 ? data.roles[i] : "");
  const seekers = data.seekers.map((s, index): Seeker => ({ kind: "seeker", rec: rec(s[1], s[2], s[3], s[4]), day: s[0], firstUsable: s[6], id: s[7], index }));
  return {
    data, seekers,
    posts: data.posts.map((p): Post => ({ kind: "post", rec: rec(p[6], p[8], p[9], p[10]), day: p[1], live: p[2] === 1, openings: p[3], flags: p[4], role: role(p[5]), id: p[7] })),
    msmes: data.providers.map((m): Msme => ({ kind: "msme", rec: rec(m[1], m[2], m[3], m[4]), day: m[0], firstLive: m[6], id: m[7] })),
    profiles: data.profiles.map((p): Profile => ({ kind: "profile", rec: seekers[p[0]].rec, day: p[1], live: p[2] === 1, flags: p[3], role: role(p[4]), seeker: p[0] })),
    unitByKey: new Map(data.units.map((u, i) => [u.key, i])),
  };
}

export function keyOf(m: Model, r: Rec, level: Level): string {
  if (level === "district") return r.place.district;
  if (level === "zone") return r.place.zone ?? ZONE_UNKNOWN;
  return m.data.units[level === "agg" ? r.a : level === "coord" ? r.c : r.q]?.key ?? "";
}
export function labelOf(m: Model, level: Level, key: string): string {
  if (level === "district" || level === "zone") return key;
  const i = m.unitByKey.get(key);
  return i === undefined ? key : m.data.units[i].label;
}
export const underPath = (m: Model, path: Step[]) => (r: Rec) => path.every(s => keyOf(m, r, s.level) === s.key);

// ---------- Metrics ----------
export type Metric = "vacancies" | "posts" | "msmes" | "callM" | "profiles" | "joined" | "usable" | "callS" | `miss:${number}`;
export const JOB_FIELDS = [{ bit: 1, label: "Has location" }, { bit: 2, label: "Has job role" }, { bit: 4, label: "Has no. of vacancies" }, { bit: 8, label: "Has salary range" }];
export const SEEKER_FIELDS = [{ bit: 1, label: "Has location" }, { bit: 2, label: "Has job role wanted" }, { bit: 4, label: "Has education" }, { bit: 8, label: "Has experience" }];
export const METRIC_LABEL: Record<string, string> = {
  vacancies: "Live vacancies", posts: "Live postings", msmes: "New MSMEs", callM: "MSMEs with no open job post",
  profiles: "Live profiles added", joined: "Unique seekers joined", usable: "Job seekers with a usable profile", callS: "Job seekers with no usable profile",
};
const usable = (p: Profile) => p.live && (p.flags & 1) !== 0 && (p.flags & 14) !== 0;

/** The records behind a number, each with what it adds to the number. */
export function itemsFor(m: Model, tab: Tab, metric: Metric, w: Window, keep: (r: Rec) => boolean): { item: Item; value: number }[] {
  const one = <T extends Item>(item: T) => ({ item, value: 1 });
  if (metric === "vacancies") return m.posts.filter(p => p.live && inWindow(p.day, w) && keep(p.rec)).map(item => ({ item, value: item.openings }));
  if (metric === "posts") return m.posts.filter(p => p.live && inWindow(p.day, w) && keep(p.rec)).map(one);
  if (metric === "msmes") return m.msmes.filter(x => inWindow(x.day, w) && keep(x.rec)).map(one);
  // Call list: no live post created by the period's last day (All time: none open now).
  if (metric === "callM") return m.msmes.filter(x => inWindow(x.day, w) && !(x.firstLive && byEnd(x.firstLive, w)) && keep(x.rec)).map(one);
  if (metric === "profiles") return m.profiles.filter(p => p.live && inWindow(p.day, w) && keep(p.rec)).map(one);
  if (metric === "joined") return m.seekers.filter(s => inWindow(s.day, w) && keep(s.rec)).map(one);
  if (metric === "callS") return m.seekers.filter(s => inWindow(s.day, w) && !(s.firstUsable && byEnd(s.firstUsable, w)) && keep(s.rec)).map(one);
  if (metric === "usable") {
    const seen = new Set<number>();
    for (const p of m.profiles) if (usable(p) && inWindow(p.day, w) && keep(p.rec)) seen.add(p.seeker);
    return [...seen].map(i => one(m.seekers[i]));
  }
  // A % cell opens the live records added in the period that miss the field.
  const bit = Number(metric.slice(5));
  const pool: (Post | Profile)[] = tab === "jobs" ? m.posts : m.profiles;
  return pool.filter(p => p.live && inWindow(p.day, w) && keep(p.rec) && (p.flags & bit) === 0).map(one);
}
export const total = (xs: { value: number }[]) => xs.reduce((s, x) => s + x.value, 0);

/** % columns count live records only, on both sides of the fraction (Parth, 24 Dec 2026). */
export function fieldShares(m: Model, tab: Tab, w: Window, keep: (r: Rec) => boolean): { have: number[]; of: number } {
  const pool: (Post | Profile)[] = (tab === "jobs" ? m.posts : m.profiles).filter(p => p.live && inWindow(p.day, w) && keep(p.rec));
  const fields = tab === "jobs" ? JOB_FIELDS : SEEKER_FIELDS;
  return { of: pool.length, have: fields.map(f => pool.filter(p => (p.flags & f.bit) !== 0).length) };
}

export type Cell = { v: number; have: number[]; of: number };
/** One pass: the main number and the % columns per row key. Main = vacancies (jobs) or profiles (seekers), both from live records added in the period. */
export function tableCells(m: Model, tab: Tab, w: Window, keep: (r: Rec) => boolean, level: Level): { total: Cell; byKey: Map<string, Cell> } {
  const fields = tab === "jobs" ? JOB_FIELDS : SEEKER_FIELDS;
  const blank = (): Cell => ({ v: 0, have: fields.map(() => 0), of: 0 });
  const totalCell = blank(), byKey = new Map<string, Cell>();
  const pool: (Post | Profile)[] = tab === "jobs" ? m.posts : m.profiles;
  for (const p of pool) {
    if (!p.live || !inWindow(p.day, w) || !keep(p.rec)) continue;
    const k = keyOf(m, p.rec, level);
    const cell = byKey.get(k) ?? byKey.set(k, blank()).get(k)!;
    const add = p.kind === "post" ? p.openings : 1;
    for (const c of [cell, totalCell]) { c.v += add; c.of++; fields.forEach((f, i) => { if (p.flags & f.bit) c.have[i]++; }); }
  }
  return { total: totalCell, byKey };
}

/** Open now, ignoring the period: header tiles follow the login and the drill-down only. */
export function openNow(m: Model, keep: (r: Rec) => boolean) {
  return {
    vacancies: total(itemsFor(m, "jobs", "vacancies", null, keep)),
    profiles: m.profiles.filter(p => p.live && keep(p.rec)).length,
  };
}

// ---------- Table rows ----------
export type Row = { key: string; label: string };
/** Every unit in scope shows, even with nothing this period; the set never depends on the period. */
export function rowsFor(m: Model, tab: Tab, path: Step[], level: Level): Row[] {
  const keep = underPath(m, path);
  const keys = new Set<string>();
  const recs: Rec[] = tab === "jobs" ? [...m.posts.map(p => p.rec), ...m.msmes.map(x => x.rec)] : m.seekers.map(s => s.rec);
  for (const r of recs) if (keep(r)) keys.add(keyOf(m, r, level));
  if (level === "district" && !path.length) for (const d of m.data.districts) keys.add(d);
  if (level === "zone") for (const z of [...ZONES, NEARBY, ZONE_UNKNOWN]) keys.add(z);
  const parent = [...path].reverse().find(s => s.level === "agg" || s.level === "coord");
  if (parent && (level === "coord" || level === "qr")) {
    const want = parent.level === "agg" ? (level === "coord" ? 1 : 2) : level === "qr" ? 1 : 0;
    const pi = m.unitByKey.get(parent.key);
    m.data.units.forEach(u => {
      if (u.level !== level || pi === undefined) return;
      let up = u.parent;
      for (let i = 1; i < want; i++) up = m.data.units[up]?.parent ?? -1;
      if (up === pi) keys.add(u.key);
    });
  }
  keys.delete("");
  return sortRows([...keys].map(key => ({ key, label: labelOf(m, level, key) })));
}

/** Levels the "See by" switch offers below the current drill path. */
export function levelsBelow(path: Step[], login: string): Level[] {
  const order: Level[] = ["district", "zone", "agg", "coord", "qr"];
  const last = path[path.length - 1];
  const gzb = login === "hhh" || path.some(s => s.level === "district" && s.key === GZB);
  const from = last ? order.indexOf(last.level) + 1 : login === "hhh" ? 1 : 0;
  return order.slice(from).filter(l => l !== "zone" || gzb);
}
export const defaultLevel = (path: Step[], login: string): Level => {
  const last = path[path.length - 1];
  return (last ? nextLevel(last.level, last.key) : null) ?? levelsBelow(path, login)[0] ?? "qr";
};

/** Splits records by one level, A to Z; the parts add up to the total. */
export function splitBy(m: Model, xs: { item: Item; value: number }[], by: Level | "original") {
  const sums = new Map<string, number>();
  for (const x of xs) { const k = by === "original" ? x.item.rec.place.original : keyOf(m, x.item.rec, by); sums.set(k, (sums.get(k) ?? 0) + x.value); }
  return sortRows([...sums].map(([key, value]) => ({ key, value, label: by === "original" ? key : labelOf(m, by, key) })));
}

// ---------- Top jobs ----------
export type RoleLine = { group: string; value: number; names: Map<string, number> };
export function topRoles(m: Model, w: Window | "live", keep: (r: Rec) => boolean): { need: RoleLine[]; want: RoleLine[] } {
  const ok = (day: string | null) => w === "live" || inWindow(day, w);
  const need = new Map<string, RoleLine>();
  for (const p of m.posts) {
    if (!p.live || !ok(p.day) || !keep(p.rec)) continue;
    const parts = splitRoles(p.role).map(raw => ({ raw, group: roleGroup(raw) })).filter((x): x is { raw: string; group: string } => !!x.group);
    splitOpenings(p.openings, parts.length).forEach((n, i) => {
      const { raw, group } = parts[i];
      const line = need.get(group) ?? { group, value: 0, names: new Map() };
      line.value += n; line.names.set(raw, (line.names.get(raw) ?? 0) + n); need.set(group, line);
    });
  }
  const wantSets = new Map<string, Set<number>>(), wantNames = new Map<string, Map<string, number>>();
  for (const p of m.profiles) {
    if (!p.live || !ok(p.day) || !keep(p.rec)) continue;
    for (const raw of splitRoles(p.role)) {
      const group = roleGroup(raw);
      if (!group) continue;
      (wantSets.get(group) ?? wantSets.set(group, new Set()).get(group)!).add(p.seeker);
      const names = wantNames.get(group) ?? wantNames.set(group, new Map()).get(group)!;
      names.set(raw, (names.get(raw) ?? 0) + 1);
    }
  }
  const want = [...wantSets].map(([group, s]) => ({ group, value: s.size, names: wantNames.get(group)! }));
  // Rankings: biggest first, ties A to Z.
  const rank = (xs: RoleLine[]) => xs.sort((a, b) => b.value - a.value || a.group.localeCompare(b.group));
  return { need: rank([...need.values()]), want: rank(want) };
}
