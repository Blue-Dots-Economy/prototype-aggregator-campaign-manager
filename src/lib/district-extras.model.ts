// Every number on My Blue Dots, per coordinator arm, from one live read. Counts only; no participant rows.
import { hasFullLocation } from "./job-location";
import { addV2Profile, emptyV2Fields, hasJobRole, istDateKey, profileChecks, v2DateInScope, type V2Fields, type V2Profile } from "./bluedots-v2.model";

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
  /** Live posts created in the period with a full location: their own map point, not just a city's centre (`hasFullLocation`). */
  periodLocated: number;
  /** Of `periodLive`: with a job role, a number of openings, pay, and all of minimum schema (role, company name, full location, openings, pay). */
  periodRole: number; periodPositions: number; periodPay: number; periodMin: number;
  /** All postings of the arm's MSMEs (any status, any date) and how many have a full location, for the Location bar. */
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
export const isJfcAreaPlace = (text: string | null | undefined) => ["Ghaziabad", "Noida"].includes(upDistrictOf(text) ?? "");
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
/** The districts the page shows (Parth's spec): Ghaziabad and the six UP TPA districts. Neighbouring districts count in them (ANCHOR);
 *  every other district is "Other districts", so the list never spreads across all 75. */
export const PROGRAMME_DISTRICTS = ["Ghaziabad", "Noida", "Lucknow", "Kanpur", "Varanasi", "Gorakhpur", "Jhansi"];
// Neighbouring districts fold into a programme district, as on Parth's page (31 Dec 2026).
const ANCHOR: Record<string, string> = {
  Hapur: "Ghaziabad", Baghpat: "Ghaziabad", Bulandshahr: "Noida",
  Barabanki: "Lucknow", Sitapur: "Lucknow", Raebareli: "Lucknow", Hardoi: "Lucknow",
  Unnao: "Kanpur", Fatehpur: "Kanpur",
  Chandauli: "Varanasi", Jaunpur: "Varanasi", Ghazipur: "Varanasi", Mirzapur: "Varanasi", Bhadohi: "Varanasi",
  Deoria: "Gorakhpur", Kushinagar: "Gorakhpur", Maharajganj: "Gorakhpur", "Sant Kabir Nagar": "Gorakhpur", Basti: "Gorakhpur",
  Lalitpur: "Jhansi", Jalaun: "Jhansi",
};
/** A detected district folded into the page's list; null for anything outside it (shown as Other districts). */
export const programmeDistrict = (d: string | null): string | null => d ? ANCHOR[d] ?? (PROGRAMME_DISTRICTS.includes(d) ? d : null) : null;
const GZB_NAME = /ghaziabad|\bgzb\b|गाज़ियाबाद|गाजियाबाद/i;
// "Meerut Road, Raj Nagar" is a street in Ghaziabad, not Meerut.
const ROAD_NAME = /[\p{L}\p{M}]+\s+(?:road|rd|marg|highway)(?![\p{L}\p{M}])/giu;
/** A district's own name wins over a Ghaziabad locality ("Shastri Nagar, Meerut" is Meerut); a road's name counts only when nothing else matches. */
export function upDistrictOf(text: string | null | undefined): string | null {
  if (!text) return null;
  const named = (t: string) => GZB_NAME.test(t) ? "Ghaziabad" : UP_DISTRICTS.find(([name, re]) => name !== "Ghaziabad" && re.test(t))?.[0] ?? null;
  return named(text.replace(ROAD_NAME, " ")) ?? (GZB_PLACE.test(text) ? "Ghaziabad" : named(text));
}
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
export type ExtrasPosting = { created_by: string; created_at: string | null; lifecycle_status: string | null; positions: number | null; is_default_geo?: boolean | null; lat?: number | null; lng?: number | null; salary_min?: number | null; salary_max?: number | null;
  /** From the posting's item state: job role as entered and the company name. */ role?: string | null; employer?: string | null };
export type ExtrasProvider = { id: string; onboarded_by_org_id: string | null; created_at?: string | null; onboarded_source_id?: string | null; onboarded_via?: string | null };
/** `qr` keeps only the seekers and employers who signed up through that QR link. */
type Scope = { from?: string | null; to?: string | null; source?: string | null; qr?: string | null };

const DAY = 86_400_000;
/** Same rule as `usableProfile` in bluedots-records.model (kept here to avoid an import cycle). */
const isUsable = (p: ExtrasProfile) => { if (p.lifecycle_status !== "live") return false; const c = profileChecks(p); return c.location && (c.role || c.education || c.experience); };
export const sourceOf = (s: string | null) => s === "link" ? "qr" : s === "jobstack_migration" ? "bulk" : s;
/** Arm of seekers and MSMEs whose sign-up names no coordinator organisation. */
export const UNATTRIBUTED = "unattributed";
const armKey = (id: string | null) => id || UNATTRIBUTED;
/** Start of the QR-level keys for people and MSMEs that did not sign up through a listed QR link. */
export const NO_QR = "no-qr";
/** The QR row someone counts in: their listed QR link, else how they joined ("no-qr:bulk"). Everyone is in exactly one. */
export const routeOf = (r: { onboarded_source_id?: string | null; onboarded_via?: string | null }, links: Set<string>) => r.onboarded_source_id && links.has(r.onboarded_source_id) ? r.onboarded_source_id : `${NO_QR}:${r.onboarded_via ?? ""}`;
const ROUTES: Record<string, [name: string, why: string]> = {
  bulk: ["Bulk upload", "Added from an uploaded list, so there is no QR code."],
  jobstack_migration: ["Bulk upload: old JobStack accounts", "Moved over from JobStack in Feb 2026, so there is no QR code."],
  voice: ["Bot call", "Signed up on a call with the voice bot, so there is no QR code."],
  self: ["Signed up themselves", "Signed up on their own, without a QR code."],
  link: ["QR code not in the list", "Signed up by a QR code that is no longer listed here or was not recorded."],
  "": ["Not recorded", "Blue Dots holds no record of how they joined."],
};
/** Name and reason of a no-QR row; null for a QR link. */
export function noQrRow(key: string): { name: string; why: string } | null {
  if (!key.startsWith(`${NO_QR}:`)) return null;
  const via = key.slice(NO_QR.length + 1), [name, why] = ROUTES[via] ?? [via, "Not a QR code. This is the name Blue Dots stores for how they joined."];
  return { name, why };
}

/** How someone joined, in the words of the Joined through filter. A QR code that is no longer listed is still a QR scan. */
const WAYS = [["qr", "QR scan"], ["voice", "Bot call"], ["self", "Signed up themselves"], ["bulk", "Bulk upload"], ["other", "Not recorded"]] as const;
export type WayRow = { way: (typeof WAYS)[number][0]; name: string; /** The QR-level rows it adds up. */ keys: string[]; c: ArmCounts };
/** QR-level rows (`qrTotals`) added up by how people and MSMEs joined. Every way is there, also with nothing in it. */
export function byWay(rows: Record<string, ArmCounts>): WayRow[] {
  const wayOf = (key: string) => {
    if (!key.startsWith(`${NO_QR}:`)) return "qr";
    const via = sourceOf(key.slice(NO_QR.length + 1));
    return WAYS.some(([w]) => w === via) ? via : "other";
  };
  return WAYS.map(([way, name]) => { const keys = Object.keys(rows).filter(k => wayOf(k) === way); return { way, name, keys, c: sumArms(keys.map(k => rows[k])) }; });
}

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

export function districtExtras(users: ExtrasUser[], profiles: ExtrasProfile[], applies: ExtrasApply[], postings: ExtrasPosting[], providers: ExtrasProvider[], coordIds: string[], scope: Scope, now = Date.now()): DistrictExtras {
  // Coordinator arms also get the unattributed arm, so people with no coordinator still count in totals.
  const arms: Record<string, ArmCounts> = Object.fromEntries([...coordIds, UNATTRIBUTED].map(id => [id, emptyArm()]));
  const armAt = (key: string | undefined): ArmCounts | undefined => key === undefined ? undefined : arms[key];
  const byUser = new Map<string, ExtrasProfile[]>();
  for (const p of profiles) { const l = byUser.get(p.created_by) ?? []; l.push(p); byUser.set(p.created_by, l); }
  const latest = new Map<string, number>();
  for (const a of applies) latest.set(a.source_item_owner, Math.max(latest.get(a.source_item_owner) ?? 0, Date.parse(a.created_at) || 0));

  for (const u of users) {
    const arm = armAt(armKey(u.onboarded_by_org_id));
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
  const armOf = new Map(provs.map(p => [p.id, armKey(p.onboarded_by_org_id)]));
  const joined = new Set<string>();
  for (const p of provs) {
    const arm = armAt(armKey(p.onboarded_by_org_id));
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
    const full = hasFullLocation(j);
    if (full) arm.posts.located++;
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
    if (full) arm.posts.periodLocated++;
    const hasRole = hasJobRole(j.role), hasPay = j.salary_min != null || j.salary_max != null;
    if (hasRole) arm.posts.periodRole++;
    if (openings > 0) arm.posts.periodPositions++;
    if (hasPay) arm.posts.periodPay++;
    if (hasRole && hasPay && openings > 0 && full && !!j.employer?.trim()) arm.posts.periodMin++;
    listings++;
    vacancies += openings;
  }
  return { arms, listings, vacancies };
}

/** Counts by coordinator, then by QR link, so the QR rows of any pick of coordinators add up to its Total.
 *  No link, or a link not in `links`, counts under how they joined (`routeOf`). */
export function qrArmsByCoord(users: ExtrasUser[], profiles: ExtrasProfile[], applies: ExtrasApply[], postings: ExtrasPosting[], providers: ExtrasProvider[], coordIds: string[], links: string[], scope: Scope, now = Date.now()): Record<string, Record<string, ArmCounts>> {
  const coords = new Set([...coordIds, UNATTRIBUTED]), known = new Set(links);
  const pairs = new Map<string, [string, string]>();
  const paired = <T extends { onboarded_by_org_id: string | null; onboarded_source_id?: string | null; onboarded_via?: string | null }>(rows: T[]): T[] => rows.filter(r => coords.has(armKey(r.onboarded_by_org_id))).map(r => {
    const pair: [string, string] = [armKey(r.onboarded_by_org_id), routeOf(r, known)];
    const key = pair.join("|");
    pairs.set(key, pair);
    return { ...r, onboarded_by_org_id: key };
  });
  const people = paired(users), msmes = paired(providers);
  const { arms } = districtExtras(people, profiles, applies, postings, msmes, [...pairs.keys()], scope, now);
  const out: Record<string, Record<string, ArmCounts>> = {};
  for (const [key, [coord, qr]] of pairs) (out[coord] ??= {})[qr] = arms[key];
  return out;
}

/** The QR rows of some coordinators (null = all of them), from `qrArmsByCoord`. */
export function qrTotals(byCoord: Record<string, Record<string, ArmCounts>>, ids: string[] | null): Record<string, ArmCounts> {
  const found = new Map<string, ArmCounts[]>();
  for (const qrs of ids ? ids.map(id => byCoord[id] ?? {}) : Object.values(byCoord)) for (const [qr, c] of Object.entries(qrs)) found.set(qr, [...(found.get(qr) ?? []), c]);
  return Object.fromEntries([...found].map(([qr, list]) => [qr, sumArms(list)]));
}

/** Job counts by the post's own area (`areaOf`, e.g. `jobArea`), then coordinator, then QR row: the Jobs side of a picked district
 *  counts the jobs that are there, whoever brought the MSME in. Only rows with posts are kept. */
export type AreaPosts = Record<string, Record<string, Record<string, CoordPostings>>>;
export function postsByArea(postings: ExtrasPosting[], providers: ExtrasProvider[], coordIds: string[], links: string[], scope: Scope, areaOf: (j: ExtrasPosting) => string, now = Date.now()): AreaPosts {
  const groups = new Map<string, ExtrasPosting[]>();
  for (const j of postings) { const a = areaOf(j); groups.set(a, [...(groups.get(a) ?? []), j]); }
  const out: AreaPosts = {};
  for (const [a, list] of groups) {
    const byCoord = qrArmsByCoord([], [], [], list, providers, coordIds, links, scope, now);
    for (const [c, qrs] of Object.entries(byCoord)) for (const [q, arm] of Object.entries(qrs)) {
      if (arm.posts.total) ((out[a] ??= {})[c] ??= {})[q] = arm.posts;
    }
  }
  return out;
}

/** One QR link, all time, for its dialog: the same counts as its table row on All time, plus when people signed up (job seekers and MSMEs together). */
export type QrStats = { all: ArmCounts; last7: number; last30: number; first: string | null; last: string | null };
export function qrStats(users: ExtrasUser[], profiles: ExtrasProfile[], applies: ExtrasApply[], postings: ExtrasPosting[], providers: ExtrasProvider[], coordIds: string[], linkIds: string[], now = Date.now()): Record<string, QrStats> {
  const arms = qrTotals(qrArmsByCoord(users, profiles, applies, postings, providers, coordIds, linkIds, {}, now), null);
  // Whole IST days, today included, like the page's Last 7 days.
  const today = Date.parse(`${istDateKey(now)}T00:00:00+05:30`);
  const out: Record<string, QrStats> = {};
  for (const r of [...users, ...providers]) {
    const id = r.onboarded_source_id;
    if (!id || !arms[id]) continue;
    const s = (out[id] ??= { all: arms[id], last7: 0, last30: 0, first: null, last: null });
    const at = Date.parse(r.created_at ?? "");
    if (!Number.isFinite(at)) continue;
    if (at >= today - 6 * DAY) s.last7++;
    if (at >= today - 29 * DAY) s.last30++;
    if (!s.first || at < Date.parse(s.first)) s.first = r.created_at!;
    if (!s.last || at > Date.parse(s.last)) s.last = r.created_at!;
  }
  return out;
}

/** What the full-district page could not place, so the page can say whether every record is counted.
 *  unlisted*: sign-ups naming a coordinator id missing from the hierarchy (counted under "No coordinator on record").
 *  orphan*: rows no number can count, because their owner is not a registered job seeker or MSME. undated: sign-ups with no readable date (All time only). */
export type Coverage = { unlistedSeekers: number; unlistedMsmes: number; orphanPosts: number; orphanProfiles: number; undated: number; /** False when the coordinator list failed to load, so test accounts could not be taken out. */ testsLeftOut?: boolean };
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

/** Drops people and employers of test coordinators (in the source list but left out of the rollup), with their profiles, applications and posts. */
export function withoutTestAccounts<U extends { id: string; onboarded_by_org_id: string | null }, V extends { id: string; onboarded_by_org_id: string | null }, P extends { created_by: string }, A extends { source_item_owner: string }, J extends { created_by: string }>(
  rows: { users: U[]; providers: V[]; profiles: P[]; applies: A[]; postings: J[] }, known: string[], rollup: string[]) {
  const listed = new Set(rollup);
  // An empty rollup says nothing about who is a test account.
  const test = new Set(listed.size ? known.filter(id => !listed.has(id)) : []);
  if (!test.size) return rows;
  const isTest = (r: { onboarded_by_org_id: string | null }) => !!r.onboarded_by_org_id && test.has(r.onboarded_by_org_id);
  const gone = new Set([...rows.users, ...rows.providers].filter(isTest).map(r => r.id));
  return {
    users: rows.users.filter(r => !gone.has(r.id)), providers: rows.providers.filter(r => !gone.has(r.id)),
    profiles: rows.profiles.filter(r => !gone.has(r.created_by)), applies: rows.applies.filter(r => !gone.has(r.source_item_owner)),
    postings: rows.postings.filter(r => !gone.has(r.created_by)),
  };
}
