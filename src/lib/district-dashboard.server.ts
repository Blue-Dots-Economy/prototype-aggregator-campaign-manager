// District dashboard read. Read-only; never returns names, mobiles or other participant details.
import { blueDotsClient } from "./blue-dots-auth.server";
import { latestUpdatedAt, rpcRollupRows } from "./rollup.server";
import { readAll } from "./bluedots-v2.server";
import { loadCoordinatorQrs } from "./scoped-seekers.server";
import { coordinatorLabel } from "./mask-name";
import { channelOf, districtsFor, isoToIstDay, placeFromPoint, placeFromText, visibleTo, CATCH_LABEL, UNKNOWN_PLACE, type Channel, type Login, type Place } from "./district-dashboard.model";

const CH: Channel[] = ["web", "voice", "bulk"];
export type Unit = { key: string; label: string; level: "agg" | "coord" | "qr"; parent: number; url?: string };
/** [joinedDay, place, agg, coord, qr, channel, firstUsableDay, shortId] */
export type SeekerRow = [string | null, number, number, number, number, number, string | null, string];
/** [seeker, createdDay, live 0|1, flags (1 location, 2 role, 4 education, 8 experience), role name] */
export type ProfileRow = [number, string | null, number, number, number];
/** [joinedDay, place, agg, coord, qr, channel, firstLivePostDay, id] */
export type ProviderRow = [string | null, number, number, number, number, number, string | null, string];
/** [provider (-1 when the MSME is outside this login), createdDay, live 0|1, openings, flags (1 location, 2 role, 4 no. of vacancies, 8 salary), role name, place, id, agg, coord, qr] */
export type PostRow = [number, string | null, number, number, number, number, number, string, number, number, number];
export type DistrictPayload = {
  login: Login; districts: string[]; dataTill: string | null; firstDay: string | null; warnings: string[];
  places: Place[]; units: Unit[]; roles: string[];
  seekers: SeekerRow[]; profiles: ProfileRow[]; providers: ProviderRow[]; posts: PostRow[];
};

type Raw = Awaited<ReturnType<typeof readRaw>>;
let rawCache: { at: number; p: Promise<Raw> } | null = null;
const RAW_TTL = 2 * 60_000;

async function readRaw() {
  const instance = "UP";
  const db = blueDotsClient(instance);
  type U = { id: string; created_at: string | null; domains: string[] | null; onboarded_by_org_id: string | null; onboarded_via: string | null; onboarded_source_id: string | null };
  type Pr = { item_id: string; created_by: string; created_at: string | null; lifecycle_status: string | null; role_wanted_raw: string | null; education_category: string | null; work_experience: string | null; is_default_geo: boolean | null; lat: number | null; lng: number | null };
  type Po = Record<string, unknown> & { item_id: string };
  type L = Record<string, unknown> & { link_id: string; coordinator_org_id: string | null };
  const usersP = readAll<U>("id", (k, n) => { let q = db.from("bluedot_users").select("id,created_at,domains,onboarded_by_org_id,onboarded_via,onboarded_source_id").eq("instance", instance); if (k) q = q.gt("id", k); return q.order("id").limit(n); }, 1000, 1000);
  const profilesP = readAll<Pr>("item_id", (k, n) => { let q = db.from("bluedot_seeker_profiles").select("item_id,created_by,created_at,lifecycle_status,role_wanted_raw,education_category,work_experience,is_default_geo,lat,lng").eq("instance", instance); if (k) q = q.gt("item_id", k); return q.order("item_id").limit(n); }, 1000, 1000);
  // select("*"): the role column name differs between sources, so it is picked below.
  const postsP = readAll<Po>("item_id", (k, n) => { let q = db.from("bluedot_job_postings").select("*").eq("instance", instance); if (k) q = q.gt("item_id", k); return q.order("item_id").limit(n); }, 1000, 1000);
  const linksP = readAll<L>("link_id", (k, n) => { let q = db.from("bluedot_registration_links").select("*").eq("instance", instance); if (k) q = q.gt("link_id", k); return q.order("link_id").limit(n); }, 1000, 1000);
  const armsP = rpcRollupRows(db, { p_instance: instance });
  const [users, profiles, posts, links, arms] = await Promise.all([usersP, profilesP, postsP, linksP, armsP]);
  if (arms.error) throw new Error("Couldn't load the aggregator list");
  const armRows = (arms.data ?? []) as { org_id: string; org_name: string | null; coordinator_org_id: string; coordinator_org_name: string | null; updated_at?: string | null }[];
  // QR names and links come from the same RPC as My Bluedots; a coordinator whose read fails is reported, not hidden.
  const coordIds = [...new Set(armRows.map(a => a.coordinator_org_id))];
  const qrInfo = new Map<string, { title: string; url: string }>();
  let qrFailed = 0, next = 0;
  await Promise.all(Array.from({ length: Math.min(5, coordIds.length) }, async () => {
    while (next < coordIds.length) {
      const c = coordIds[next++];
      try { for (const q of await loadCoordinatorQrs(instance, c)) qrInfo.set(q.linkId, { title: q.title, url: q.url }); }
      catch { qrFailed++; }
    }
  }));
  return { users, profiles, posts, links, armRows, qrInfo, qrFailed };
}
function loadRaw() {
  if (rawCache && Date.now() - rawCache.at < RAW_TTL) return rawCache.p;
  const p = readRaw();
  rawCache = { at: Date.now(), p };
  p.catch(() => { if (rawCache?.p === p) rawCache = null; });
  return p;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const roleOfPost = (p: Record<string, unknown>) => str(p.role_raw) || str(p.role) || str(p.job_role) || str(p.title);
const minDay = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);

export async function loadDistrictDashboard(login: Login): Promise<DistrictPayload> {
  const raw = await loadRaw();
  const warnings: string[] = [];
  if (raw.qrFailed) warnings.push(`QR codes of ${raw.qrFailed} coordinator${raw.qrFailed === 1 ? "" : "s"} could not be read, so some QR names and links are missing.`);

  // Index tables, filled only with what this login can see.
  const places: Place[] = [], placeIdx = new Map<string, number>();
  const place = (p: Place) => { const k = `${p.original}|${p.zone ?? ""}`; let i = placeIdx.get(k); if (i === undefined) { i = places.length; places.push(p); placeIdx.set(k, i); } return i; };
  const units: Unit[] = [], unitIdx = new Map<string, number>();
  const unit = (u: Unit) => { let i = unitIdx.get(u.key); if (i === undefined) { i = units.length; units.push(u); unitIdx.set(u.key, i); } return i; };
  const roles: string[] = [], roleIdx = new Map<string, number>();
  const role = (r: string) => { if (!r) return -1; let i = roleIdx.get(r); if (i === undefined) { i = roles.length; roles.push(r); roleIdx.set(r, i); } return i; };

  const arm = new Map(raw.armRows.map(a => [a.coordinator_org_id, a]));
  const linkCoord = new Map(raw.links.map(l => [l.link_id, l.coordinator_org_id]));
  const linkPlace = new Map(raw.links.map(l => [l.link_id, placeFromText(str(l.district) || str(l.event_location))]));
  /** Aggregator, coordinator and QR units for a person; null when their organisation is not a dashboard arm (test or removed). */
  const chain = (orgId: string | null, sourceId: string | null, ch: Channel): [number, number, number] | null => {
    const a = orgId ? arm.get(orgId) : undefined;
    if (orgId && !a) return null;
    if (!a) {
      const label = CATCH_LABEL[ch];
      const ai = unit({ key: `agg:x:${ch}`, label, level: "agg", parent: -1 });
      const ci = unit({ key: `coord:x:${ch}`, label, level: "coord", parent: ai });
      return [ai, ci, unit({ key: `qr:x:${ch}`, label, level: "qr", parent: ci })];
    }
    const ai = unit({ key: `agg:${a.org_id}`, label: a.org_name?.trim() || `Aggregator · ${a.org_id.slice(-4)}`, level: "agg", parent: -1 });
    const ci = unit({ key: `coord:${a.coordinator_org_id}`, label: coordinatorLabel(a.coordinator_org_id, a.coordinator_org_name), level: "coord", parent: ai });
    const qrOk = !!sourceId && linkCoord.get(sourceId) === a.coordinator_org_id;
    const info = qrOk ? raw.qrInfo.get(sourceId!) : undefined;
    const qi = qrOk
      ? unit({ key: `qr:${sourceId}`, label: info?.title ?? `QR · ${sourceId!.slice(-4)}`, level: "qr", parent: ci, url: info?.url })
      : unit({ key: `qr:x:${a.coordinator_org_id}:${ch}`, label: CATCH_LABEL[ch], level: "qr", parent: ci });
    return [ai, ci, qi];
  };

  // Seekers
  const profilesBy = new Map<string, typeof raw.profiles>();
  for (const p of raw.profiles) { const l = profilesBy.get(p.created_by) ?? []; l.push(p); profilesBy.set(p.created_by, l); }
  const seekers: SeekerRow[] = [], profiles: ProfileRow[] = [], providers: ProviderRow[] = [], posts: PostRow[] = [];
  let firstDay: string | null = null;
  const postsBy = new Map<string, typeof raw.posts>();
  for (const p of raw.posts) { const by = str(p.created_by); const l = postsBy.get(by) ?? []; l.push(p); postsBy.set(by, l); }

  for (const u of raw.users) {
    const ch = channelOf(u.onboarded_via);
    const qrPlace = u.onboarded_source_id ? linkPlace.get(u.onboarded_source_id) ?? null : null;
    const joined = isoToIstDay(u.created_at);
    const domains = u.domains ?? [];
    if (domains.includes("seeker")) {
      const ps = profilesBy.get(u.id) ?? [];
      const own = ps.map(p => placeFromPoint(p.lat, p.lng, p.is_default_geo)).find(Boolean) ?? null;
      const pl = own ?? qrPlace ?? UNKNOWN_PLACE;
      const c = visibleTo(login, pl, ch) ? chain(u.onboarded_by_org_id, u.onboarded_source_id, ch) : null;
      if (c) {
        const si = seekers.length;
        let firstUsable: string | null = null;
        for (const p of ps) {
          const loc = !!placeFromPoint(p.lat, p.lng, p.is_default_geo);
          const r = str(p.role_wanted_raw);
          const hasRole = !!r && r.toLowerCase() !== "any";
          const flags = (loc ? 1 : 0) | (hasRole ? 2 : 0) | (str(p.education_category) ? 4 : 0) | (str(p.work_experience) ? 8 : 0);
          const live = p.lifecycle_status === "live" ? 1 : 0;
          const day = isoToIstDay(p.created_at);
          if (live && (flags & 1) && (flags & 14)) firstUsable = minDay(firstUsable, day);
          profiles.push([si, day, live, flags, hasRole ? role(r) : -1]);
        }
        seekers.push([joined, place(pl), c[0], c[1], c[2], CH.indexOf(ch), firstUsable, u.id.slice(-8)]);
        firstDay = minDay(firstDay, joined);
      }
    }
    if (domains.includes("provider")) {
      const ps = postsBy.get(u.id) ?? [];
      const own = ps.map(p => placeFromPoint(p.lat, p.lng, p.is_default_geo as boolean | null)).find(Boolean) ?? null;
      const pl = own ?? qrPlace ?? UNKNOWN_PLACE;
      const provVisible = visibleTo(login, pl, ch);
      // A job post counts where the post is; an MSME counts where it first posted.
      const seen = ps.map(p => { const own = placeFromPoint(p.lat, p.lng, p.is_default_geo as boolean | null); return { p, own, pp: own ?? pl }; }).filter(x => visibleTo(login, x.pp, ch));
      if (!provVisible && !seen.length) continue;
      const c = chain(u.onboarded_by_org_id, u.onboarded_source_id, ch);
      if (!c) continue;
      let firstLive: string | null = null;
      for (const p of ps) if (p.lifecycle_status === "live") firstLive = minDay(firstLive, isoToIstDay(p.created_at as string | null));
      if (provVisible) firstDay = minDay(firstDay, joined);
      const mi = provVisible ? providers.push([joined, place(pl), c[0], c[1], c[2], CH.indexOf(ch), firstLive, u.id]) - 1 : -1;
      for (const { p, own, pp } of seen) {
        const r = roleOfPost(p);
        const openings = p.positions == null ? 1 : Math.max(0, Number(p.positions) || 0);
        const flags = (own ? 1 : 0) | (r ? 2 : 0) | (p.positions != null ? 4 : 0) | (p.salary_min != null || p.salary_max != null ? 8 : 0);
        posts.push([mi, isoToIstDay(p.created_at as string | null), p.lifecycle_status === "live" ? 1 : 0, openings, flags, role(r), place(pp), p.item_id, c[0], c[1], c[2]]);
      }
    }
  }
  // Every QR code of a coordinator this login can see shows, even with nobody this period,
  // but only QR codes placed in this login's area (EkStep: all).
  for (const l of raw.links) {
    const ci = unitIdx.get(`coord:${l.coordinator_org_id}`);
    if (ci === undefined) continue;
    const lp = linkPlace.get(l.link_id);
    if (login !== "ekstep" && !(lp && visibleTo(login, lp, "web"))) continue;
    const info = raw.qrInfo.get(l.link_id);
    unit({ key: `qr:${l.link_id}`, label: info?.title ?? `QR · ${l.link_id.slice(-4)}`, level: "qr", parent: ci, url: info?.url });
  }
  return { login, districts: districtsFor(login), dataTill: latestUpdatedAt(raw.armRows), firstDay, warnings, places, units, roles, seekers, profiles, providers, posts };
}
