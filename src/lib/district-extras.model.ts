// Every number on My Blue Dots, per coordinator arm, from one live read. Counts only; no participant rows.
import { addV2Profile, emptyV2Fields, profileChecks, v2DateInScope, type V2Fields, type V2Profile } from "./bluedots-v2.model";

/** Seekers who signed up in the period (cohort), and where that cohort is now. */
export type ArmSeekers = {
  signedUp: number; started: number; live: number; applied: number;
  /** Of `live`, people with a usable profile: real location plus job role, education or experience. */
  usable: number;
  /** Activity of the live seekers: the four add up to `live`. */
  new7d: number; active: number; atRisk: number; inactive: number;
  /** Field completion across the live profiles of the cohort. */
  fields: V2Fields;
};
/** Employers who joined in the period, and the live job posts those same employers have open now. */
export type ArmEmployers = { joined: number; new7d: number; withLiveJob: number; livePosts: number; openings: number };
/** Job posts open right now, whatever the period; `periodLive`/`periodOpenings` are the live ones created in the period. */
export type CoordPostings = { live: number; draft: number; openings: number; periodLive: number; periodOpenings: number; msmes: number; periodMsmes: number;
  /** Live posts created in the period that carry a real location (not the default geo). */
  periodLocated: number;
  /** Of `periodLive`: with a job role, a number of openings, pay, and all of minimum schema (role, company name, location, openings, pay). */
  periodRole: number; periodPositions: number; periodPay: number; periodMin: number;
  /** All postings of the arm's MSMEs (any status, any date) and how many have a real location, for the Location bar. */
  total: number; located: number };
/** Live today, whatever the period: people of the arm with a live profile, and how many of them have a usable one. */
export type ArmOpen = { livePeople: number; usablePeople: number };
export type ArmCounts = { seekers: ArmSeekers; employers: ArmEmployers; posts: CoordPostings; open: ArmOpen };
export type DistrictExtras = {
  arms: Record<string, ArmCounts>;
  /** Live job posts created in the period, and their openings. */
  listings: number; vacancies: number;
};
/** A QR registration link in the district, for the QR filter. */
export type DistrictQr = { id: string; title: string; coordinatorId: string | null };
// Ghaziabad city and its main localities, in English and Hindi. Used on QR locations first, names second.
const GZB_PLACE = /ghaziabad|\bgzb\b|गाज़ियाबाद|गाजियाबाद|indirapuram|vaishali|vasundhara|kaushambi|sahibabad|raj ?nagar|kavi ?nagar|crossings republik|\bloni\b|modinagar|modi nagar|muradnagar|murad nagar|vijay ?nagar|govindpuram|nandgram|pratap vihar|shastri nagar/i;
export const isGzbPlace = (text: string | null | undefined) => !!text && GZB_PLACE.test(text);
// Noida (Gautam Buddh Nagar district, Greater Noida included), in English and Hindi.
const NOIDA_PLACE = /noida|gautam ?buddh?a? ?nagar|नोएडा|नोयडा|गौतम ?बुद्ध ?नगर/i;
/** Ghaziabad or Noida: the area a JFC login in UP may read. */
export const isJfcAreaPlace = (text: string | null | undefined) => isGzbPlace(text) || (!!text && NOIDA_PLACE.test(text));
// UP districts the District filter offers, matched on QR district text, QR location, then names; programmeDistrict() then folds them into the page list.
// The first seven keep their Hindi spellings. The rest are English names (old names included), as whole words so short ones
// like Mau or Etah don't match inside other words. Earlier entries win, so a Ghaziabad locality (e.g. Kaushambi) stays Ghaziabad.
// shortcut: Kaushambi district can't be told apart from the Ghaziabad locality of the same name; add it if a coordinator works there.
const UP_DISTRICTS: [string, RegExp][] = [
  ["Ghaziabad", GZB_PLACE], ["Noida", NOIDA_PLACE], ["Lucknow", /lucknow|लखनऊ/i], ["Kanpur", /kanpur|कानपुर/i],
  ["Varanasi", /varanasi|banaras|benaras|वाराणसी|बनारस/i], ["Gorakhpur", /gorakhpur|गोरखपुर/i], ["Jhansi", /jhansi|झांसी|झाँसी/i],
  ["Agra", /\b(agra)\b/i],
  ["Aligarh", /\b(aligarh)\b/i],
  ["Ambedkar Nagar", /\b(ambedkar ?nagar)\b/i],
  ["Amethi", /\b(amethi)\b/i],
  ["Amroha", /\b(amroha|jyotiba ?phule ?nagar)\b/i],
  ["Auraiya", /\b(auraiya)\b/i],
  ["Ayodhya", /\b(ayodhya|faizabad)\b/i],
  ["Azamgarh", /\b(azamgarh)\b/i],
  ["Baghpat", /\b(baghpat|bagpat)\b/i],
  ["Bahraich", /\b(bahraich)\b/i],
  ["Ballia", /\b(ballia)\b/i],
  ["Balrampur", /\b(balrampur)\b/i],
  ["Banda", /\b(banda)\b/i],
  ["Barabanki", /\b(bara ?banki)\b/i],
  ["Bareilly", /\b(bareilly|bareli)\b/i],
  ["Basti", /\b(basti)\b/i],
  ["Bhadohi", /\b(bhadohi|sant ravidas ?nagar)\b/i],
  ["Bijnor", /\b(bijnor)\b/i],
  ["Budaun", /\b(budaun|badaun)\b/i],
  ["Bulandshahr", /\b(bulandshahr|bulandshahar)\b/i],
  ["Chandauli", /\b(chandauli)\b/i],
  ["Chitrakoot", /\b(chitrakoot)\b/i],
  ["Deoria", /\b(deoria)\b/i],
  ["Etah", /\b(etah)\b/i],
  ["Etawah", /\b(etawah)\b/i],
  ["Farrukhabad", /\b(farrukhabad)\b/i],
  ["Fatehpur", /\b(fatehpur)\b/i],
  ["Firozabad", /\b(firozabad)\b/i],
  ["Ghazipur", /\b(ghazipur)\b/i],
  ["Gonda", /\b(gonda)\b/i],
  ["Hamirpur", /\b(hamirpur)\b/i],
  ["Hapur", /\b(hapur)\b/i],
  ["Hardoi", /\b(hardoi)\b/i],
  ["Hathras", /\b(hathras)\b/i],
  ["Jalaun", /\b(jalaun|orai)\b/i],
  ["Jaunpur", /\b(jaunpur)\b/i],
  ["Kannauj", /\b(kannauj)\b/i],
  ["Kasganj", /\b(kasganj)\b/i],
  ["Kushinagar", /\b(kushinagar|padrauna)\b/i],
  ["Lakhimpur Kheri", /\b(lakhimpur|kheri)\b/i],
  ["Lalitpur", /\b(lalitpur)\b/i],
  ["Maharajganj", /\b(maharajganj|mahrajganj)\b/i],
  ["Mahoba", /\b(mahoba)\b/i],
  ["Mainpuri", /\b(mainpuri)\b/i],
  ["Mathura", /\b(mathura)\b/i],
  ["Mau", /\b(mau)\b/i],
  ["Meerut", /\b(meerut)\b/i],
  ["Mirzapur", /\b(mirzapur)\b/i],
  ["Moradabad", /\b(moradabad)\b/i],
  ["Muzaffarnagar", /\b(muzaffarnagar|muzaffar nagar)\b/i],
  ["Pilibhit", /\b(pilibhit)\b/i],
  ["Pratapgarh", /\b(pratapgarh)\b/i],
  ["Prayagraj", /\b(prayagraj|allahabad)\b/i],
  ["Raebareli", /\b(rae ?bareli)\b/i],
  ["Rampur", /\b(rampur)\b/i],
  ["Saharanpur", /\b(saharanpur)\b/i],
  ["Sambhal", /\b(sambhal)\b/i],
  ["Sant Kabir Nagar", /\b(sant kabir ?nagar)\b/i],
  ["Shahjahanpur", /\b(shahjahanpur)\b/i],
  ["Shamli", /\b(shamli)\b/i],
  ["Shravasti", /\b(shravasti)\b/i],
  ["Siddharthnagar", /\b(siddharth ?nagar)\b/i],
  ["Sitapur", /\b(sitapur)\b/i],
  ["Sonbhadra", /\b(sonbhadra|sonebhadra)\b/i],
  ["Sultanpur", /\b(sultanpur)\b/i],
  ["Unnao", /\b(unnao)\b/i],
];
export const UP_DISTRICT_NAMES = UP_DISTRICTS.map(([name]) => name);
/** The districts the page shows (Parth's spec): Ghaziabad and the six UP TPA districts. Hapur and Baghpat count in Ghaziabad;
 *  every other district is "Other districts", so the list never spreads across all 75. */
export const PROGRAMME_DISTRICTS = ["Ghaziabad", "Noida", "Lucknow", "Kanpur", "Varanasi", "Gorakhpur", "Jhansi"];
const ANCHOR: Record<string, string> = { Hapur: "Ghaziabad", Baghpat: "Ghaziabad" };
/** A detected district folded into the page's list; null for anything outside it (shown as Other districts). */
export const programmeDistrict = (d: string | null): string | null => d ? ANCHOR[d] ?? (PROGRAMME_DISTRICTS.includes(d) ? d : null) : null;
export const upDistrictOf = (text: string | null | undefined): string | null => (text ? UP_DISTRICTS.find(([, re]) => re.test(text))?.[0] ?? null : null);
/** One district per coordinator: the district most of its QR links name, else its first QR location that names one. */
export function coordinatorDistricts(links: { coordinator_org_id: string | null; district?: string | null }[], locationDistrict: Map<string, string>): Record<string, string> {
  const votes = new Map<string, Map<string, number>>();
  for (const l of links) {
    const d = upDistrictOf(l.district);
    if (!l.coordinator_org_id || !d) continue;
    const v = votes.get(l.coordinator_org_id) ?? new Map<string, number>();
    v.set(d, (v.get(d) ?? 0) + 1);
    votes.set(l.coordinator_org_id, v);
  }
  const out: Record<string, string> = {};
  for (const [c, d] of locationDistrict) out[c] = d;
  for (const [c, v] of votes) out[c] = [...v].sort((a, b) => b[1] - a[1])[0][0];
  return out;
}
export type ExtrasUser = { id: string; created_at: string; onboarded_by_org_id: string | null; onboarded_via: string | null; onboarded_source_id?: string | null };
export type ExtrasProfile = Omit<V2Profile, "item_id" | "created_at">;
export type ExtrasApply = { source_item_owner: string; created_at: string };
export type ExtrasPosting = { created_by: string; created_at: string | null; lifecycle_status: string | null; positions: number | null; is_default_geo?: boolean | null; salary_min?: number | null; salary_max?: number | null;
  /** From the posting's item state: job role as entered and the company name. */ role?: string | null; employer?: string | null };
export type ExtrasProvider = { id: string; onboarded_by_org_id: string | null; created_at?: string | null; onboarded_source_id?: string | null };
/** `qr` keeps only the seekers and employers who signed up through that QR link. */
type Scope = { from?: string | null; to?: string | null; source?: string | null; qr?: string | null };

const DAY = 86_400_000;
/** Same rule as `usableProfile` in bluedots-records.model (kept here to avoid an import cycle). */
const isUsable = (p: ExtrasProfile) => { if (p.lifecycle_status !== "live") return false; const c = profileChecks(p); return c.location && (c.role || c.education || c.experience); };
const sourceOf = (s: string | null) => s === "link" ? "qr" : s === "jobstack_migration" ? "bulk" : s;
/** Arm of seekers and MSMEs whose sign-up names no coordinator organisation. */
export const UNATTRIBUTED = "unattributed";
const armKey = (id: string | null) => id || UNATTRIBUTED;
/** QR-level key for people and MSMEs that did not sign up through a QR link. */
export const NO_QR = "no-qr";

export const emptyArm = (): ArmCounts => ({
  seekers: { signedUp: 0, started: 0, live: 0, applied: 0, usable: 0, new7d: 0, active: 0, atRisk: 0, inactive: 0, fields: emptyV2Fields() },
  employers: { joined: 0, new7d: 0, withLiveJob: 0, livePosts: 0, openings: 0 },
  posts: { live: 0, draft: 0, openings: 0, periodLive: 0, periodOpenings: 0, msmes: 0, periodMsmes: 0, periodLocated: 0, periodRole: 0, periodPositions: 0, periodPay: 0, periodMin: 0, total: 0, located: 0 },
  open: { livePeople: 0, usablePeople: 0 },
});

/** Adds arms together; used for organisation rows and district totals so every level sums the same way. */
export function sumArms(list: (ArmCounts | undefined)[]): ArmCounts {
  const t = emptyArm();
  for (const a of list) {
    if (!a) continue;
    for (const k of Object.keys(t.seekers) as (keyof ArmSeekers)[]) if (k !== "fields") t.seekers[k] += a.seekers[k];
    for (const k of Object.keys(t.seekers.fields) as (keyof V2Fields)[]) t.seekers.fields[k] += a.seekers.fields[k];
    for (const k of Object.keys(t.employers) as (keyof ArmEmployers)[]) t.employers[k] += a.employers[k];
    for (const k of Object.keys(t.posts) as (keyof CoordPostings)[]) t.posts[k] += a.posts[k];
    t.open.livePeople += a.open.livePeople;
    t.open.usablePeople += a.open.usablePeople;
  }
  return t;
}

export function districtExtras(users: ExtrasUser[], profiles: ExtrasProfile[], applies: ExtrasApply[], postings: ExtrasPosting[], providers: ExtrasProvider[], coordIds: string[], scope: Scope, now = Date.now(), by: "coord" | "qr" = "coord"): DistrictExtras {
  // `by: "qr"` keys the arms by QR link (ids passed in `coordIds`) instead of by coordinator.
  const keyOf = (orgId: string | null, sourceId?: string | null) => by === "qr" ? sourceId || NO_QR : armKey(orgId);
  // Coordinator arms also get the unattributed arm, so people with no coordinator still count in totals.
  const arms: Record<string, ArmCounts> = Object.fromEntries([...coordIds, ...(by === "coord" ? [UNATTRIBUTED] : [])].map(id => [id, emptyArm()]));
  // By QR, a source id that is not one of the district's links (deleted or out-of-area) counts under NO_QR, not nowhere.
  const armAt = (key: string | undefined) => key === undefined ? undefined : arms[key] ?? (by === "qr" ? arms[NO_QR] : undefined);
  const byUser = new Map<string, ExtrasProfile[]>();
  for (const p of profiles) { const l = byUser.get(p.created_by) ?? []; l.push(p); byUser.set(p.created_by, l); }
  const latest = new Map<string, number>();
  for (const a of applies) latest.set(a.source_item_owner, Math.max(latest.get(a.source_item_owner) ?? 0, Date.parse(a.created_at) || 0));

  for (const u of users) {
    const arm = armAt(keyOf(u.onboarded_by_org_id, u.onboarded_source_id));
    if (!arm) continue;
    // Open today counts every person of the arm, whenever they joined (source and QR filters still apply).
    const all = byUser.get(u.id) ?? [];
    if ((!scope.source || sourceOf(u.onboarded_via) === scope.source) && (!scope.qr || u.onboarded_source_id === scope.qr)) {
      // People, not profiles, so this matches the Live job seekers card (one person with two live profiles is one).
      if (all.some(p => p.lifecycle_status === "live")) arm.open.livePeople++;
      if (all.some(isUsable)) arm.open.usablePeople++;
    }
    if (!v2DateInScope(u.created_at, scope)) continue;
    if (scope.source && sourceOf(u.onboarded_via) !== scope.source) continue;
    if (scope.qr && u.onboarded_source_id !== scope.qr) continue;
    const s = arm.seekers;
    s.signedUp++;
    const ps = byUser.get(u.id) ?? [];
    const live = ps.filter(p => p.lifecycle_status === "live");
    if (live.length || ps.some(p => p.lifecycle_status === "draft")) s.started++;
    const last = latest.get(u.id) ?? 0;
    // Any application counts, even one whose date can't be read (the records list counts it too).
    if (latest.has(u.id)) s.applied++;
    if (!live.length) continue;
    s.live++;
    if (live.some(isUsable)) s.usable++;
    s[Date.parse(u.created_at) >= now - 7 * DAY ? "new7d" : last >= now - 30 * DAY ? "active" : last >= now - 90 * DAY ? "atRisk" : "inactive"]++;
    for (const p of live) addV2Profile(s.fields, p);
  }

  const provs = scope.qr ? providers.filter(p => p.onboarded_source_id === scope.qr) : providers;
  const armOf = new Map(provs.map(p => [p.id, keyOf(p.onboarded_by_org_id, p.onboarded_source_id)]));
  const joined = new Set<string>();
  for (const p of provs) {
    const arm = armAt(keyOf(p.onboarded_by_org_id, p.onboarded_source_id));
    if (!arm || !v2DateInScope(p.created_at ?? null, scope)) continue;
    joined.add(p.id);
    arm.employers.joined++;
    if (Date.parse(p.created_at ?? "") >= now - 7 * DAY) arm.employers.new7d++;
  }
  const withLive = new Set<string>(), anyLive = new Set<string>(), periodLive = new Set<string>();
  let listings = 0, vacancies = 0;
  for (const j of postings) {
    const arm = armAt(armOf.get(j.created_by));
    if (!arm) continue;
    arm.posts.total++;
    if (j.is_default_geo === false) arm.posts.located++;
    if (j.lifecycle_status === "draft") arm.posts.draft++;
    if (j.lifecycle_status !== "live") continue;
    const openings = Math.max(0, Number(j.positions ?? 0));
    arm.posts.live++;
    arm.posts.openings += openings;
    if (!anyLive.has(j.created_by)) { anyLive.add(j.created_by); arm.posts.msmes++; }
    if (joined.has(j.created_by)) {
      if (!withLive.has(j.created_by)) { withLive.add(j.created_by); arm.employers.withLiveJob++; }
      arm.employers.livePosts++;
      arm.employers.openings += openings;
    }
    if (!v2DateInScope(j.created_at, scope)) continue;
    arm.posts.periodLive++;
    if (!periodLive.has(j.created_by)) { periodLive.add(j.created_by); arm.posts.periodMsmes++; }
    arm.posts.periodOpenings += openings;
    if (j.is_default_geo === false) arm.posts.periodLocated++;
    const hasRole = !!j.role?.trim() && !/^(na|any)$/i.test(j.role.trim()), hasPay = j.salary_min != null || j.salary_max != null;
    if (hasRole) arm.posts.periodRole++;
    if (openings > 0) arm.posts.periodPositions++;
    if (hasPay) arm.posts.periodPay++;
    if (hasRole && hasPay && openings > 0 && j.is_default_geo === false && !!j.employer?.trim()) arm.posts.periodMin++;
    listings++;
    vacancies += openings;
  }
  return { arms, listings, vacancies };
}

/** New seekers (split by where their profile is now) and new MSMEs per IST day, week or month of the period. */
export type TrendPoint = { key: string; live: number; draft: number; other: number; msmes: number };
export type Trend = { unit: "day" | "week" | "month"; points: TrendPoint[] };
const IST = 5.5 * 3_600_000;
const istKey = (t: number) => new Date(t + IST).toISOString().slice(0, 10);
/** Start (UTC ms) of the IST bucket holding `t`. Weeks start on Monday. */
function bucketStart(t: number, unit: Trend["unit"]): number {
  const d = new Date(t + IST);
  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), unit === "month" ? 1 : d.getUTCDate());
  return (unit === "week" ? day - ((d.getUTCDay() + 6) % 7) * DAY : day) - IST;
}
const nextBucket = (t: number, unit: Trend["unit"]) => {
  if (unit !== "month") return t + (unit === "week" ? 7 : 1) * DAY;
  const d = new Date(t + IST);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - IST;
};
/** Same cohort rules as `districtExtras` (arm must be known, date and source in scope), so the bars add up to Signed up and MSMEs joined. */
export function extrasTrend(users: ExtrasUser[], profiles: ExtrasProfile[], providers: ExtrasProvider[], armIds: Set<string>, scope: Scope, now = Date.now()): Trend {
  const known = (orgId: string | null) => armIds.has(armKey(orgId)) || armKey(orgId) === UNATTRIBUTED;
  const seekers = users.filter(u => known(u.onboarded_by_org_id) && v2DateInScope(u.created_at, scope) && (!scope.source || sourceOf(u.onboarded_via) === scope.source) && (!scope.qr || u.onboarded_source_id === scope.qr));
  const msmes = providers.filter(p => known(p.onboarded_by_org_id) && v2DateInScope(p.created_at ?? null, scope) && (!scope.qr || p.onboarded_source_id === scope.qr));
  const times = [...seekers.map(u => Date.parse(u.created_at)), ...msmes.map(p => Date.parse(p.created_at ?? ""))].filter(Number.isFinite);
  const start = scope.from ? Date.parse(scope.from) : times.length ? times.reduce((a, b) => Math.min(a, b)) : now;
  const end = scope.to ? Date.parse(scope.to) : now;
  const span = end - start;
  const unit: Trend["unit"] = span <= 31 * DAY ? "day" : span <= 366 * DAY ? "week" : "month";
  const points = new Map<string, TrendPoint>();
  for (let t = bucketStart(start, unit); t < end; t = nextBucket(t, unit)) points.set(istKey(t), { key: istKey(t), live: 0, draft: 0, other: 0, msmes: 0 });
  const at = (t: number) => { const k = istKey(bucketStart(t, unit)); let p = points.get(k); if (!p) { p = { key: k, live: 0, draft: 0, other: 0, msmes: 0 }; points.set(k, p); } return p; };
  const status = new Map<string, "live" | "draft">();
  for (const p of profiles) if (p.lifecycle_status === "live") status.set(p.created_by, "live"); else if (p.lifecycle_status === "draft" && !status.has(p.created_by)) status.set(p.created_by, "draft");
  // A row with an unreadable date counts in the totals (no date scope) but has no bar to sit in.
  for (const u of seekers) { const t = Date.parse(u.created_at); if (Number.isFinite(t)) at(t)[status.get(u.id) ?? "other"]++; }
  for (const p of msmes) { const t = Date.parse(p.created_at ?? ""); if (Number.isFinite(t)) at(t).msmes++; }
  return { unit, points: [...points.values()].sort((a, b) => a.key.localeCompare(b.key)) };
}

/** Per QR link, all time: the field completion of what it brought, seekers' live profiles and MSMEs' postings. */
export type QrFields = { seekers: V2Fields; postings: { total: number; live: number; salary: number; location: number; positions: number } };
export function qrFieldStats(users: ExtrasUser[], profiles: ExtrasProfile[], postings: ExtrasPosting[], providers: ExtrasProvider[]): Record<string, QrFields> {
  const out: Record<string, QrFields> = {};
  const get = (id: string) => (out[id] ??= { seekers: emptyV2Fields(), postings: { total: 0, live: 0, salary: 0, location: 0, positions: 0 } });
  const seekerQr = new Map(users.filter(u => u.onboarded_source_id).map(u => [u.id, u.onboarded_source_id!]));
  for (const p of profiles) { const q = seekerQr.get(p.created_by); if (q && p.lifecycle_status === "live") addV2Profile(get(q).seekers, p); }
  const providerQr = new Map(providers.filter(p => p.onboarded_source_id).map(p => [p.id, p.onboarded_source_id!]));
  for (const j of postings) {
    const q = providerQr.get(j.created_by);
    if (!q) continue;
    const t = get(q).postings;
    t.total++;
    if (j.lifecycle_status === "live") t.live++;
    if (j.salary_min != null || j.salary_max != null) t.salary++;
    if (j.is_default_geo === false) t.location++;
    if (Number(j.positions ?? 0) > 0) t.positions++;
  }
  return out;
}

/** What the full-district page could not place, so the page can say whether every record is counted.
 *  unlisted*: sign-ups naming a coordinator id missing from the hierarchy (counted under "No coordinator on record").
 *  orphan*: rows no number can count, because their owner is not a registered job seeker or MSME. undated: sign-ups with no readable date (All time only). */
export type Coverage = { unlistedSeekers: number; unlistedMsmes: number; orphanPosts: number; orphanProfiles: number; undated: number };
export function coverageOf(users: ExtrasUser[], providers: ExtrasProvider[], postings: { created_by: string }[], profiles: { created_by: string }[], knownArms: Set<string>): Coverage {
  const unlisted = (id: string | null) => !!id && !knownArms.has(id);
  const seekerIds = new Set(users.map(u => u.id)), msmeIds = new Set(providers.map(p => p.id));
  const undated = (d: string | null | undefined) => !Number.isFinite(Date.parse(d ?? ""));
  return {
    unlistedSeekers: users.filter(u => unlisted(u.onboarded_by_org_id)).length,
    unlistedMsmes: providers.filter(p => unlisted(p.onboarded_by_org_id)).length,
    orphanPosts: postings.filter(j => !msmeIds.has(j.created_by)).length,
    orphanProfiles: new Set(profiles.filter(p => !seekerIds.has(p.created_by)).map(p => p.created_by)).size,
    undated: users.filter(u => undated(u.created_at)).length + providers.filter(p => undated(p.created_at)).length,
  };
}
