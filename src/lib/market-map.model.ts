// The market map's counts, worked out from raw items and applications. A TypeScript version of
// bluedotsdashboard's src/server/market-sql/*.sql: same districts, markets, kinds of work and rules.
import { CENTRES, OUTLINES, type Centre } from "@/components/market-map/markets";
import { instanceOf, withEmptyMarkets, type CoverageRow, type Instance, type MarketData } from "@/components/market-map/datasets";
import { NO_ROLE, type EmployerRow, type FamilyRow, type PoolRow } from "@/components/market-map/lib/families";
import type { FlowRow } from "@/components/market-map/lib/flows";
import { OPENINGS_CAP, type CellRow, type District, type MarketRow } from "@/components/market-map/lib/logic";

export const SEEKER = "profile_1.0", JOB = "job_posting_1.0";
type Text = string | null | undefined;
export type RawItem = {
  item_id: string; instance: string; item_type: string; lat: number | null; lng: number | null; is_default_geo: boolean | null; created_at: string;
  role?: Text; positions?: Text; jobProviderName?: Text; itiTrade?: Text; nameOfJobRolesInterestedIn?: Text; polytechnicDiploma?: Text;
  vocationalTrainingOther?: Text; collegeQualification?: Text; schoolQualification?: Text; educationCategory?: Text;
};
export type RawAction = {
  action_id: string; instance: string; source_item_id: string; target_item_id: string; source_item_type: string; target_item_type: string;
  action_status: string | null; created_at: string;
};
type Bad = "no_location" | "default" | null;
export type Item = {
  id: string; inst: Instance; job: boolean; lat: number; lng: number; at: number; createdAt: string; bad: Bad;
  district: District | null; market: string | null; openings: number; family: string; employer: string;
};

// First match wins; no match = Other. Postgres \m and \M (start and end of a word) become B and E.
const B = "(?<![\\p{L}\\p{N}_])(?=[\\p{L}\\p{N}_])", E = "(?<=[\\p{L}\\p{N}_])(?![\\p{L}\\p{N}_])";
const RULES = ([
  ["Not stated", String.raw`^[\s|]*$`],
  ["Healthcare & care", String.raw`nurs|health|duty assistant|dietetic|caretaker|care ?giver|pharmac|panchakarma|hospital|medical|doctor|patient|phlebotom|\mgda\M`],
  ["Beauty & wellness", String.raw`beauty|makeup|make-up|salon|hair|spa\M|wellness|yoga`],
  ["Tailoring, fashion & garments", String.raw`sew|tailor|garment|embroider|fashion|stitch|textile|spinning`],
  ["Construction & civil", String.raw`civil|draughtsman|draftsman|facade|foreman|mason|plumb|carpent|construct|site engineer|surveyor`],
  ["Electronics & repair", String.raw`electronic|pcb|ict system|mobile|cctv|broadband|led light|peripheral|hardware|telecom`],
  ["Electrical", String.raw`electric|solar|wire|wiring|cable`],
  ["Welding & fabrication", String.raw`weld|fabricat`],
  ["Mechanic, auto & AC", String.raw`mechanic|automobile|motor vehicle|diesel|refrigeration|air condition|\mac\M|two wheeler|tractor`],
  ["Office & data entry", String.raw`data entry|computer operat|office|admin|clerical|clerk|back office|\mmis\M|receptionist|front desk|document`],
  ["IT & software", String.raw`software|developer|python|java|\mit\M|web|data analy|computer science|computer application|\mbca\M|b\.c\.a|programm|coding|autocad|auto-cad|design engineer`],
  ["Machine & production", String.raw`cnc|vmc|lathe|turner|machinist|machine operat|operator|production|assembly|manufactur|mould|plant|\mpress|quality|qa-qc|\mqc\M|robotic|additive`],
  ["Fitter & maintenance", String.raw`fitter|mechanical|maintenance|technician`],
  ["Accounts & finance", String.raw`account|financ|billing|tally|b\.? ?com|commerce|cashier|banking|loan`],
  ["Sales & marketing", String.raw`sales|marketing|promoter|business develop|insurance|advisor|\masm\M|\mbde\M`],
  ["Customer service", String.raw`customer|call cent|tele|bpo|support|crm|voice`],
  ["Retail & store", String.raw`retail|\mstore|crew|floor|shop|counter`],
  ["Logistics & delivery", String.raw`warehouse|loader|loading|picker|deliver|driver|driving|logistic|courier|packag|transport|dispatch`],
  ["Teaching & training", String.raw`teach|trainer|tutor|b\.?ed\M|education`],
  ["Helper & general", String.raw`helper|labou?r|worker|unskilled|housekeep|clean|security|guard|peon|attendant`],
  ["ITI, any trade", String.raw`\miti\M`],
  ["Open to anything", String.raw`\many(thing)?\M`],
  ["Studied, no trade stated", String.raw`bachelor|master|\mb\.?a\M|\mb\.?sc|\mb\.?e\M|b\.?tech|\mm\.?a\M|degree|graduat|diploma|college|school|\mpu\M|10th|12th|l\.?l\.?b|हाईस्कूल|इंटरमीडिएट|बी०ए०|vocational|certification|polytechnic`],
] as const).map(([family, pat]) => [family, new RegExp(pat.replaceAll("\\m", B).replaceAll("\\M", E), "u")] as const);

const families = new Map<string, string>(); // role text -> family: few texts, many items
export function familyOf(text: string): string {
  let f = families.get(text);
  if (f === undefined) {
    f = RULES.find(([, re]) => re.test(text))?.[0] ?? "Other";
    if (families.size > 20_000) families.clear();
    families.set(text, f);
  }
  return f;
}

/** Free text without phone numbers: Indian mobiles (with or without +91, split 5 + 5), landlines with an STD code, and any run of 10+ digits. */
const noPhones = (t: string) =>
  t.replace(/(?:\+?91[\s-]?)?(?<![0-9])[6-9][0-9]{4}[\s-]?[0-9]{5}(?![0-9])|(?<![0-9])0[0-9]{2,4}[\s-][0-9]{6,8}(?![0-9])|[0-9]{10,}/g, " ");

/** Openings of a posting: the first number of 1-6 digits in the free text once phone numbers are removed, 1 when there is none, at most 50. */
export const openingsOf = (positions: Text) => Math.min(Number(/(?<![0-9])[0-9]{1,6}(?![0-9])/.exec(noPhones(positions ?? ""))?.[0] ?? 1), OPENINGS_CAP);

type Pt = readonly [number, number];
const RINGS = OUTLINES.features.map((f) => {
  const ring = (f.geometry.type === "Polygon" ? f.geometry.coordinates : f.geometry.coordinates[0])[0] as unknown as Pt[];
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const district = f.properties.district as District;
  return { district, inst: instanceOf(district), ring, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
});
export function districtOf(inst: string, lat: number, lng: number): District | null {
  for (const { district, inst: i, ring, box } of RINGS) {
    if (i !== inst || lng < box[0] || lat < box[1] || lng > box[2] || lat > box[3]) continue;
    let inside = false;
    for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
      const [xa, ya] = ring[a], [xb, yb] = ring[b];
      if (ya > lat !== yb > lat && lng < ((xb - xa) * (lat - ya)) / (yb - ya) + xa) inside = !inside;
    }
    if (inside) return district;
  }
  return null;
}

/** Straight-line km, flat-earth at the first point's latitude (fine within a district). */
const km = (lat: number, lng: number, lat2: number, lng2: number) =>
  Math.hypot((lng - lng2) * 111.32 * Math.cos((lat * Math.PI) / 180), (lat - lat2) * 110.57);
/** Nearest market centre, or the district's REST row when it is beyond that market's radius. */
export function marketOf(district: string, lat: number, lng: number): string {
  let best: Centre | null = null, min = Infinity;
  for (const c of CENTRES) {
    if (c.district !== district) continue;
    const d = km(lat, lng, c.lat, c.lng);
    if (d < min) { min = d; best = c; }
  }
  return min <= best!.radius_km ? best!.market_id : `${best!.market_id.slice(0, 3)}-REST`;
}

const SEEKER_TRADE = ["itiTrade", "nameOfJobRolesInterestedIn", "polytechnicDiploma", "vocationalTrainingOther"] as const;
const SEEKER_TEXT = [...SEEKER_TRADE, "collegeQualification", "schoolQualification", "educationCategory"] as const;
/** A seeker's kind of work from their trade; education decides only when the trade says nothing we recognise (a driver with a B.Com stays a driver). */
export function seekerFamily(r: Partial<Record<(typeof SEEKER_TEXT)[number], Text>>): string {
  const join = (keys: readonly string[]) => keys.map((k) => r[k as keyof typeof r]).filter((v) => v != null).join(" ").toLowerCase();
  const trade = familyOf(join(SEEKER_TRADE));
  return trade === "Not stated" || trade === "Other" ? familyOf(join(SEEKER_TEXT)) : trade;
}
export function toItem(r: RawItem): Item {
  const job = r.item_type === JOB, inst = r.instance as Instance;
  const lat = Number(r.lat), lng = Number(r.lng);
  // 0,0 is a blank GPS fix, not a place.
  const placed = r.lat != null && r.lng != null && Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
  const district = placed ? districtOf(inst, lat, lng) : null;
  const role = (r.role ?? "").trim();
  const text = job ? (role === "na" || role === "Any" ? "" : role) : "";
  return {
    id: r.item_id, inst, job, lat, lng, at: Date.parse(r.created_at), createdAt: r.created_at,
    bad: !placed ? "no_location" : r.is_default_geo ? "default" : null,
    district, market: district && marketOf(district, lat, lng),
    openings: job ? openingsOf(r.positions) : 0, family: job ? familyOf(text.toLowerCase()) : seekerFamily(r), employer: r.jobProviderName ?? "",
  };
}

const COMPANY_WORDS = new RegExp(`${B}(m/s|ms|pvt|private|ltd|limited|corp|corporation|company|co|india|inc|llp|and|the)${E}`, "gu");
const TEST_EMPLOYER = new RegExp(`^(test${E}|abcd$|xyz|dummy)|test (company|organi[sz]ation)`, "u");
/** Display name and merge key ("V R L Limited" = "Vrl"); null for test postings and postings without a name. */
/** True for a test posting's employer name. */
export const isTestEmployer = (raw: string) => TEST_EMPLOYER.test(noPhones(raw).replace(/\s+/g, " ").trim().toLowerCase());
export function employerOf(raw: string): { name: string; key: string } | null {
  // A phone number typed into the name never reaches the screen or the CSV.
  const clean = noPhones(raw).replace(/\s+/g, " ").trim();
  const low = clean.toLowerCase();
  if (!/[\p{L}\p{N}]/u.test(low) || TEST_EMPLOYER.test(low)) return null;
  const key = low.replace(COMPANY_WORDS, "").replace(/[^a-z0-9]/g, "") || low; // a name in Hindi or Kannada keeps itself as key
  // Short words typed in capitals stay so (SBI, V R L) inside a mixed-case name; a name typed all in capitals,
  // and every other word, gets a capital first letter only.
  const shouty = clean === clean.toUpperCase();
  const name = clean.replace(/[\p{L}\p{M}\p{N}]+/gu, (w) => (!shouty && w.length <= 4 && w === w.toUpperCase() ? w : w[0].toUpperCase() + w.slice(1).toLowerCase()));
  return { name, key };
}

type Counts = Pick<MarketRow, "seekers" | "postings" | "postings_recent" | "openings" | "openings_recent" | "postings_30d" | "openings_30d">;
const zero = (): Counts => ({ seekers: 0, postings: 0, postings_recent: 0, openings: 0, openings_recent: 0, postings_30d: 0, openings_30d: 0 });
const DAY = 86_400_000;
const centre = new Map(CENTRES.map((c) => [c.market_id, c]));

/** `live`: live items. `past`: items no longer live that an application points at (only their place is used). */
export function buildMarketData(live: Item[], past: Item[], actions: RawAction[], now = Date.now()): MarketData {
  const add = (c: Counts, i: Item) => {
    if (!i.job) { c.seekers++; return; }
    c.postings++; c.openings += i.openings;
    if (i.at >= now - 180 * DAY) { c.postings_recent++; c.openings_recent += i.openings; }
    if (i.at >= now - 30 * DAY) { c.postings_30d++; c.openings_30d += i.openings; }
  };
  const get = <T,>(m: Map<string, T>, k: string, make: () => T): T => { let v = m.get(k); if (!v) m.set(k, (v = make())); return v; };
  const markets = new Map<string, MarketRow>(), fams = new Map<string, FamilyRow>(), cells = new Map<string, CellRow>(), coverage = new Map<string, CoverageRow>();
  const newest: Partial<Record<Instance, string>> = {};
  const newestAt: Partial<Record<Instance, number>> = {};
  const onMap: Item[] = [];

  // Test postings ("test company", "dummy") count nowhere, not only in the employer table.
  const tests = new Set([...live, ...past].filter((i) => i.job && isTestEmployer(i.employer)).map((i) => `${i.inst}|${i.id}`));
  live = live.filter((i) => !tests.has(`${i.inst}|${i.id}`));
  for (const i of live) {
    if (i.at > (newestAt[i.inst] ?? 0)) { newestAt[i.inst] = i.at; newest[i.inst] = i.createdAt; }
    const kind = i.job ? "Job postings" : "Seekers";
    const cov = (district: District | "") => get(coverage, `${i.inst}|${district}|${kind}`, () => ({ district, instance: i.inst, kind, total_live: 0, usable: 0, outside_district: 0, default_point: 0, no_location: 0, usable_pct: 0 }));
    const state = cov("");
    state.total_live++;
    if (i.bad === "no_location") state.no_location++;
    else if (i.bad === "default") state.default_point++;
    else if (!i.district) state.outside_district++;
    if (i.bad || !i.district || !i.market) continue;
    state.usable++;
    const own = cov(i.district);
    own.total_live++; own.usable++;
    onMap.push(i);
    const { district, market: id } = i, c = centre.get(id);
    add(get(markets, id, () => ({ district, market_id: id, market: c?.market ?? "Rest of district", localities: c?.localities ?? "Places beyond the radius of every market centre", lat: c?.lat ?? null, lng: c?.lng ?? null, radius_km: c?.radius_km ?? 0, ...zero() })), i);
    add(get(fams, `${id}|${i.family}`, () => ({ district, market_id: id, family: i.family, ...zero() })), i);
    const cell_lat = Math.round(i.lat * 100) / 100, cell_lng = Math.round(i.lng * 100) / 100;
    const cell = get(cells, `${id}|${cell_lat}|${cell_lng}`, () => ({ district, market_id: id, cell_lat, cell_lng, seekers: 0, postings: 0, postings_recent: 0, postings_30d: 0 }));
    if (!i.job) cell.seekers++;
    else { cell.postings++; if (i.at >= now - 180 * DAY) cell.postings_recent++; if (i.at >= now - 30 * DAY) cell.postings_30d++; }
  }
  for (const c of coverage.values()) c.usable_pct = Math.round((1000 * c.usable) / c.total_live) / 10;

  return {
    markets: withEmptyMarkets([...markets.values()]), coverage: [...coverage.values()], cells: [...cells.values()], families: [...fams.values()],
    pool: poolOf(onMap), flows: flowsOf([...live, ...past], actions, now, tests), employers: employersOf(onMap, actions, now),
    computedAt: new Date(now).toISOString(), newest,
  };
}

/** Per market and kind of work: jobs with under 5 matching seekers within 10 km, seekers with no matching job within 10 km. */
function poolOf(items: Item[]): PoolRow[] {
  const out = new Map<string, PoolRow>();
  const groups = new Map<string, Item[]>();
  for (const i of items) {
    if (NO_ROLE.has(i.family)) continue;
    const k = `${i.district}|${i.family}`, g = groups.get(k);
    if (g) g.push(i); else groups.set(k, [i]);
  }
  for (const group of groups.values()) {
    const jobs = group.filter((i) => i.job), seekers = group.filter((i) => !i.job);
    for (const i of group) {
      const k = `${i.market}|${i.family}`;
      let r = out.get(k);
      if (!r) out.set(k, (r = { district: i.district!, market_id: i.market!, family: i.family, jobs: 0, openings: 0, hard_jobs: 0, hard_openings: 0, seekers: 0, stranded_seekers: 0 }));
      let near = 0;
      const need = i.job ? 5 : 1;
      for (const o of i.job ? seekers : jobs) {
        const [j, p] = i.job ? [i, o] : [o, i]; // measured from the job both ways, so the two counts agree
        if (km(j.lat, j.lng, p.lat, p.lng) <= 10 && ++near >= need) break;
      }
      if (i.job) { r.jobs++; r.openings += i.openings; if (near < need) { r.hard_jobs++; r.hard_openings += i.openings; } }
      else { r.seekers++; if (near < need) r.stranded_seekers++; }
    }
  }
  return [...out.values()];
}

/** Applications from the seeker's market to the job's market; cancelled ones are left out. */
function flowsOf(items: Item[], actions: RawAction[], now: number, tests: Set<string>): FlowRow[] {
  const at = new Map(items.map((i) => [`${i.inst}|${i.id}`, i]));
  const place = (i?: Item) => (!i ? "unknown" : i.bad ?? i.market ?? "outside");
  const out = new Map<string, FlowRow>();
  for (const a of actions) {
    if (!a.action_status || a.action_status === "cancelled" || a.source_item_type !== SEEKER || a.target_item_type !== JOB) continue;
    if (tests.has(`${a.instance}|${a.target_item_id}`)) continue; // applications to test postings count nowhere either
    const s = at.get(`${a.instance}|${a.source_item_id}`), j = at.get(`${a.instance}|${a.target_item_id}`);
    const district = s?.district ?? j?.district;
    if (!district) continue;
    const from_market = place(s), to_market = place(j), k = `${district}|${from_market}|${to_market}`;
    let r = out.get(k);
    if (!r) out.set(k, (r = { district, from_market, to_market, applications: 0, accepted: 0, applications_recent: 0 }));
    r.applications++;
    if (a.action_status === "accepted") r.accepted++;
    if (Date.parse(a.created_at) >= now - 180 * DAY) r.applications_recent++;
  }
  return [...out.values()];
}

/** The six biggest employers of each market by openings. */
function employersOf(items: Item[], actions: RawAction[], now: number): EmployerRow[] {
  const applied = new Map<string, { n: number; ok: number }>();
  for (const a of actions) {
    // Same rule as flowsOf: cancelled applications are left out.
    if (!a.action_status || a.action_status === "cancelled" || a.source_item_type !== SEEKER || a.target_item_type !== JOB) continue;
    const t = applied.get(a.target_item_id) ?? { n: 0, ok: 0 };
    t.n++; if (a.action_status === "accepted") t.ok++;
    applied.set(a.target_item_id, t);
  }
  const by = new Map<string, Map<string, EmployerRow & { names: Map<string, number> }>>();
  for (const i of items) {
    const e = i.job ? employerOf(i.employer) : null;
    if (!e) continue;
    let m = by.get(i.market!);
    if (!m) by.set(i.market!, (m = new Map()));
    let r = m.get(e.key);
    if (!r) m.set(e.key, (r = { district: i.district!, market_id: i.market!, employer: "", postings: 0, openings: 0, postings_30d: 0, applications: 0, accepted: 0, employers_in_market: 0, names: new Map() }));
    r.postings++; r.openings += i.openings;
    if (i.at >= now - 30 * DAY) r.postings_30d++;
    const t = applied.get(i.id);
    if (t) { r.applications += t.n; r.accepted += t.ok; }
    r.names.set(e.name, (r.names.get(e.name) ?? 0) + 1);
  }
  return [...by.values()].flatMap((m) =>
    [...m.values()]
      .map(({ names, ...r }) => ({ ...r, employers_in_market: m.size, employer: [...names].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0] }))
      .sort((a, b) => b.openings - a.openings || b.postings - a.postings || (a.employer < b.employer ? -1 : 1))
      .slice(0, 6));
}
