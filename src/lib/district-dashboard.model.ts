// District dashboard (spec: Parth Shah, Dec 2026). Pure helpers shared by the server read and the page.
import { isGzbPlace } from "./district-extras.model";

export type Login = "ekstep" | "hhh" | "samadhan";
export type Channel = "web" | "voice" | "bulk";
export type Level = "district" | "zone" | "agg" | "coord" | "qr";
export type PeriodKey = "today" | "last7" | "this_week" | "this_month" | "last_month" | "all" | "custom";

export const OTHER = "Other districts";
export const UNKNOWN = "Location not known";
export const NEARBY = "Nearby districts";
export const ZONE_UNKNOWN = "Zone not known";
export const GZB = "Ghaziabad";
export const PROGRAMME = ["Gautam Buddh Nagar", "Ghaziabad", "Gorakhpur", "Jhansi", "Kanpur", "Lucknow", "Varanasi"];
export const SAMADHAN = ["Gautam Buddh Nagar", "Gorakhpur", "Jhansi", "Kanpur", "Lucknow", "Varanasi"];
export const ZONES = ["Ghaziabad City", "Loni & Tronica City", "Masuri & Dasna", "Modinagar", "Muradnagar", "Sahibabad & Mohan Nagar", "Vijaynagar"];
/** Small districts that count in a programme district (their anchor). */
export const ANCHORS: Record<string, string> = {
  Hapur: GZB, Baghpat: GZB, Bulandshahr: "Gautam Buddh Nagar",
  Barabanki: "Lucknow", Sitapur: "Lucknow", "Rae Bareli": "Lucknow", Hardoi: "Lucknow",
  Unnao: "Kanpur", "Kanpur Dehat": "Kanpur", Fatehpur: "Kanpur",
  Chandauli: "Varanasi", Jaunpur: "Varanasi", Ghazipur: "Varanasi", Mirzapur: "Varanasi", Bhadohi: "Varanasi",
  Deoria: "Gorakhpur", Kushinagar: "Gorakhpur", Maharajganj: "Gorakhpur", "Sant Kabir Nagar": "Gorakhpur", Basti: "Gorakhpur",
  Lalitpur: "Jhansi", Jalaun: "Jhansi",
};
export const CATCH_LABEL: Record<Channel, string> = { web: "Website sign-up (default aggregator)", voice: "Direct bot call, no QR", bulk: "Bulk upload" };
/** Catch-all rows always come last, in this fixed order (spec section 4). */
export const CATCH_ORDER = [CATCH_LABEL.web, CATCH_LABEL.voice, CATCH_LABEL.bulk, NEARBY, ZONE_UNKNOWN, OTHER, UNKNOWN];

/** Districts a login sees, in display order. */
export function districtsFor(login: Login): string[] {
  if (login === "hhh") return [GZB];
  if (login === "samadhan") return [...SAMADHAN, UNKNOWN];
  return [...PROGRAMME, OTHER, UNKNOWN];
}

// shortcut: no pincode on Blue Dots rows (only lat/lng), so a dot goes to the nearest reference point below,
// within 40 km. Swap for pincode_zones / district_anchors once Parth's lists exist.
type Pt = [place: string, lat: number, lng: number, zone?: string];
const POINTS: Pt[] = [
  [GZB, 28.67, 77.44, "Ghaziabad City"], [GZB, 28.65, 77.42, "Vijaynagar"], [GZB, 28.83, 77.57, "Modinagar"],
  [GZB, 28.78, 77.5, "Muradnagar"], [GZB, 28.68, 77.36, "Sahibabad & Mohan Nagar"], [GZB, 28.75, 77.29, "Loni & Tronica City"],
  [GZB, 28.7, 77.53, "Masuri & Dasna"],
  ["Gautam Buddh Nagar", 28.57, 77.32], ["Gautam Buddh Nagar", 28.47, 77.5], ["Gautam Buddh Nagar", 28.13, 77.56],
  ["Lucknow", 26.85, 80.95], ["Lucknow", 26.92, 80.71], ["Lucknow", 26.69, 80.98],
  ["Kanpur", 26.45, 80.33], ["Kanpur", 26.84, 80.07], ["Kanpur", 26.15, 80.17],
  ["Varanasi", 25.32, 82.97], ["Varanasi", 25.5, 82.82],
  ["Gorakhpur", 26.76, 83.37], ["Gorakhpur", 26.98, 83.27], ["Gorakhpur", 26.55, 83.35],
  ["Jhansi", 25.45, 78.57], ["Jhansi", 25.24, 79.13], ["Jhansi", 25.72, 78.95],
  ["Hapur", 28.73, 77.78], ["Hapur", 28.79, 78.1], ["Baghpat", 28.95, 77.22], ["Baghpat", 29.1, 77.26],
  // Neighbours: listed so their dots are not pulled into a programme district.
  ["Delhi", 28.63, 77.22], ["Delhi", 28.72, 77.15], ["Delhi", 28.53, 77.2], ["Delhi", 28.65, 77.07], ["Delhi", 28.67, 77.29],
  ["Meerut", 28.98, 77.71], ["Bulandshahr", 28.4, 77.85], ["Faridabad", 28.41, 77.31], ["Gurugram", 28.46, 77.03], ["Sonipat", 28.99, 77.02],
  ["Unnao", 26.55, 80.49], ["Barabanki", 26.93, 81.2], ["Kanpur Dehat", 26.42, 79.95], ["Sitapur", 27.57, 80.68], ["Rae Bareli", 26.23, 81.23],
  ["Chandauli", 25.27, 83.27], ["Mirzapur", 25.15, 82.57], ["Jaunpur", 25.75, 82.68], ["Bhadohi", 25.4, 82.57], ["Ghazipur", 25.58, 83.58],
  ["Deoria", 26.5, 83.78], ["Kushinagar", 26.74, 83.89], ["Maharajganj", 27.13, 83.56], ["Sant Kabir Nagar", 26.77, 83.03], ["Basti", 26.8, 82.73],
  ["Datia", 25.67, 78.46], ["Lalitpur", 24.69, 78.41], ["Jalaun", 25.99, 79.45],
  ["Hardoi", 27.4, 80.13], ["Fatehpur", 25.93, 80.81],
];
const km = (a: number, b: number, c: number, d: number) => {
  const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r;
  return Math.sqrt(x * x + y * y) * 6371;
};
export type Place = { original: string; district: string; zone: string | null };
const placeOf = (original: string, zone?: string | null): Place => {
  const district = ANCHORS[original] ?? (PROGRAMME.includes(original) ? original : original === UNKNOWN ? UNKNOWN : OTHER);
  return { original, district, zone: district !== GZB ? null : ANCHORS[original] ? NEARBY : zone ?? ZONE_UNKNOWN };
};
export const UNKNOWN_PLACE: Place = placeOf(UNKNOWN);
/** A dot's place from its own point. Default-geo and missing points have no location. */
export function placeFromPoint(lat: unknown, lng: unknown, isDefaultGeo: boolean | null | undefined): Place | null {
  const a = Number(lat), b = Number(lng);
  if (isDefaultGeo === true || lat == null || lng == null || !Number.isFinite(a) || !Number.isFinite(b) || (a === 0 && b === 0)) return null;
  let best: Pt | null = null, bestKm = 40;
  for (const p of POINTS) { const d = km(a, b, p[1], p[2]); if (d < bestKm) { best = p; bestKm = d; } }
  return best ? placeOf(best[0], best[3]) : placeOf(OTHER);
}
const TEXT_PLACES: [RegExp, string][] = [
  [/noida|gautam ?buddh?a? ?nagar|नोएडा|नोयडा|गौतम/i, "Gautam Buddh Nagar"], [/lucknow|लखनऊ/i, "Lucknow"], [/kanpur|कानपुर/i, "Kanpur"],
  [/varanasi|banaras|benares|kashi|वाराणसी|बनारस/i, "Varanasi"], [/gorakhpur|गोरखपुर/i, "Gorakhpur"], [/jhansi|झांसी|झाँसी/i, "Jhansi"],
  [/hapur|हापुड़/i, "Hapur"], [/baghpat|बागपत/i, "Baghpat"], [/delhi|दिल्ली/i, "Delhi"], [/meerut|मेरठ/i, "Meerut"],
];
/** The People & Jobs area a job post is in, from its own map point: a programme district, "other", or "unknown" (no point). */
export function jobArea(j: { lat?: number | null; lng?: number | null; is_default_geo?: boolean | null }): string {
  const p = placeFromPoint(j.lat, j.lng, j.is_default_geo);
  if (!p) return "unknown";
  return p.district === "Gautam Buddh Nagar" ? "Noida" : PROGRAMME.includes(p.district) ? p.district : "other";
}
/** Fallback place from a QR code's district text (the dot's own sign-up place, never the aggregator's district). */
export function placeFromText(text: string | null | undefined): Place | null {
  if (!text?.trim()) return null;
  if (isGzbPlace(text)) return placeOf(GZB, ZONE_UNKNOWN);
  for (const [re, name] of TEXT_PLACES) if (re.test(text)) return placeOf(name);
  return placeOf(OTHER);
}

export function channelOf(via: string | null | undefined): Channel {
  const v = (via ?? "").toLowerCase();
  if (v === "voice") return "voice";
  // shortcut: jobstack_migration (old platform import) is shown as Bulk upload until Parth names a row for it.
  if (v === "bulk" || v === "jobstack_migration") return "bulk";
  return "web";
}

/** Login scope (spec "Who sees what"). Owner-org rules need aggregators.owner_org, which the source does not have yet. */
export function visibleTo(login: Login, place: Place, channel: Channel): boolean {
  if (login === "ekstep") return true;
  if (login === "hhh") return place.district === GZB;
  return SAMADHAN.includes(place.district) || (place.district === UNKNOWN && channel === "voice");
}

// ---------- Roles (Top jobs) ----------
const ROLE_RULES: [RegExp, string][] = [
  [/account|tally|cashier|billing/, "Accounts"], [/sales|counter|marketing|telecall|tele call|bpo|call cent|customer/, "Sales & customer service"],
  [/tailor|sewing|stitch|silai|darzi/, "Tailor"], [/pack/, "Packer"], [/driver|chauffeur/, "Driver"], [/security|guard|watchman|chowkidar/, "Security guard"],
  [/deliver|courier|rider/, "Delivery"], [/electric/, "Electrician"], [/plumb/, "Plumber"], [/weld/, "Welder"], [/mechanic|technician|fitter/, "Mechanic & technician"],
  [/cook|chef|kitchen/, "Cook"], [/teach|tutor/, "Teacher"], [/computer|data entry|operator computer|typist/, "Computer operator"],
  [/clean|housekeep|sweeper|maid/, "Housekeeping"], [/reception|front desk/, "Receptionist"], [/machine|cnc|lathe|operator|production/, "Machine operator"],
  [/warehouse|store|picker|loader|godown/, "Warehouse"], [/beaut|salon|parlour|parlor/, "Beautician"], [/nurse|\bward\b|hospital|medical/, "Healthcare"],
  [/helper|labour|labor|worker|majdoor|mazdoor/, "Helper"], [/office|admin|clerk|back office/, "Office staff"], [/supervisor|manager|incharge/, "Supervisor"],
];
const titleCase = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase());
export function normaliseRole(raw: string): string { return raw.toLowerCase().replace(/[^\p{L}\p{M} ]+/gu, " ").replace(/\s+/g, " ").trim(); }
/** Merges a role name into its group: the first rule that matches wins; unmatched names are their own group. */
export function roleGroup(raw: string): string | null {
  const n = normaliseRole(raw);
  if (!n || n === "any" || n === "na" || n === "n a" || n === "none") return null;
  for (const [re, g] of ROLE_RULES) if (re.test(n)) return g;
  return titleCase(n);
}
/** Splits "Packer / Helper & Driver" into parts. */
export const splitRoles = (raw: string | null | undefined) => (raw ?? "").replace(/\bn\/a\b/gi, "").split(/,|\/|&|\band\b|\|/i).map(s => s.trim()).filter(Boolean);
/** Splits openings equally across the parts; the first part takes the remainder. */
export function splitOpenings(n: number, parts: number): number[] {
  if (parts <= 0) return [];
  const base = Math.floor(n / parts);
  return Array.from({ length: parts }, (_, i) => base + (i === 0 ? n - base * parts : 0));
}

// ---------- Periods (IST, inclusive day strings) ----------
const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;
export const istDay = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10);
export const isoToIstDay = (iso: string | null | undefined) => { const t = iso ? Date.parse(iso) : NaN; return Number.isFinite(t) ? istDay(t) : null; };
const addDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY) + 1;
export type Window = { from: string; to: string } | null;
/** A real calendar day "YYYY-MM-DD" (rejects 2026-13-01 and 2026-02-30). */
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
export function periodWindow(key: PeriodKey, now: number, custom?: { from?: string | null; to?: string | null }): Window {
  const today = istDay(now);
  const d = new Date(today + "T00:00:00Z");
  if (key === "today") return { from: today, to: today };
  if (key === "last7") return { from: addDays(today, -6), to: today };
  if (key === "this_week") return { from: addDays(today, -((d.getUTCDay() + 6) % 7)), to: today };
  if (key === "this_month") return { from: today.slice(0, 8) + "01", to: today };
  if (key === "last_month") {
    const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
    return { from: first, to: addDays(today.slice(0, 8) + "01", -1) };
  }
  if (key === "custom") {
    const ok = (v?: string | null) => isDay(v);
    if (!ok(custom?.from) || !ok(custom?.to)) return null;
    const [from, to] = [custom!.from!, custom!.to!].sort();
    return { from, to };
  }
  return null;
}
/** Same number of days just before; none for All time or when it would start before the first data day. */
export function previousWindow(w: Window, firstDay: string | null): Window {
  if (!w) return null;
  const n = daysBetween(w.from, w.to);
  const prev = { from: addDays(w.from, -n), to: addDays(w.from, -1) };
  return firstDay && prev.from < firstDay ? null : prev;
}
export const inWindow = (day: string | null, w: Window) => !w || (!!day && day >= w.from && day <= w.to);
export const byEnd = (day: string | null, w: Window) => !w || (!!day && day <= w.to);

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDay = (day: string, year = true) => `${Number(day.slice(8))} ${MON[Number(day.slice(5, 7)) - 1]}${year ? " " + day.slice(0, 4) : ""}`;
/** "14 Dec to 20 Dec 2026"; one day shows once. */
export function fmtWindow(w: Window, firstDay?: string | null): string {
  if (!w) return firstDay ? `${fmtDay(firstDay)} to today` : "All time";
  if (w.from === w.to) return fmtDay(w.from);
  return `${fmtDay(w.from, w.from.slice(0, 4) !== w.to.slice(0, 4))} to ${fmtDay(w.to)}`;
}
export const fmtNum = (n: number) => Math.round(n).toLocaleString("en-IN");
export const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);

// ---------- Rows ----------
/** A to Z, catch-all rows last in the fixed order. */
export function sortRows<T extends { label: string }>(rows: T[]): T[] {
  const rank = (l: string) => { const i = CATCH_ORDER.indexOf(l); return i < 0 ? -1 : i; };
  return [...rows].sort((a, b) => rank(a.label) - rank(b.label) || a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
}
export const NEXT: Record<Level, Level | null> = { district: "agg", zone: "agg", agg: "coord", coord: "qr", qr: null };
export const LEVEL_LABEL: Record<Level, string> = { district: "District", zone: "Zone", agg: "Aggregator", coord: "Coordinator", qr: "QR code" };
/** The next level after a drill step; Ghaziabad opens its zones. */
export function nextLevel(level: Level, key: string): Level | null {
  return level === "district" && key === GZB ? "zone" : NEXT[level];
}
