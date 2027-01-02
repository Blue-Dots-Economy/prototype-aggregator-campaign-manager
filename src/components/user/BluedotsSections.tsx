// Sections of My Blue Dots: the cards, top jobs and Ghaziabad zones, and the definitions behind every number.
import { useState, type ReactNode } from "react";
import { ArrowDown, Info } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ArmCounts, WayRow } from "@/lib/district-extras.model";
import type { Metric, RoleRow, TopGap, ZoneRow } from "@/lib/district-extras.functions";
import { deltaText } from "./bluedots-metrics";

const fmt = (n: number) => n.toLocaleString("en-IN");

/** Plain-language meaning of every figure; the same text in the headline, funnel, table and the notes. */
export const DEFINE = {
  signedUp: "People who signed up in the period, by any route (bot call, QR scan, bulk upload, self sign-up). Each person counted once.",
  live: "People who joined in this period and have a profile employers can see right now. Someone with two profiles counts once.",
  drafts: "People who started a profile but have not published it yet.",
  applied: "People who joined in this period and have applied to at least one job (at any time).",
  joined: "Shops and small businesses (MSMEs) that signed up in this period. Each one counted once.",
  withLiveJob: "Of those MSMEs, how many have at least one job open right now.",
  periodLive: "Jobs posted in this period that are open now, by any MSME in this area (also ones that joined earlier). In a district, the jobs whose own map point is there. Unpublished and closed jobs are left out.",
  periodOpenings: "How many people those open jobs need in total. One job can need several people.",
  usable: "A live profile with a real location plus a job role, education or experience, so it can be matched to jobs.",
  minSchema: "A job post that has all five: job role, company name, full location (more than just the city), number of people needed and pay.",
  period: "Shows people and MSMEs who joined, and jobs posted, between these dates. The 'today' numbers ignore it.",
  source: "Show only job seekers who joined this way: bot call, QR scan, bulk upload or signing up themselves. It never changes the numbers about jobs.",
  area: "Job posts and vacancies count in the district of the job's own map point. MSMEs and job seekers count in their coordinator's district, found from the coordinator's QR codes. You see Ghaziabad and the six other programme districts; neighbouring districts count in the nearest one (for example Hapur in Ghaziabad, Unnao in Kanpur). All other districts are grouped as Other districts.",
  noQr: "Everyone who did not use a QR code has a row for how they joined (bulk upload, bot call, on their own), so the counts add up to the Total.",
  openPostsToday: "People needed on every job open in this area right now, whatever the period and whenever it was posted.",
  openProfilesToday: "Job seekers in this area with a profile employers can see right now, whenever they joined.",
  noLiveJob: "MSMEs that joined in this period but have no open job now.",
  noUsable: "People who joined in this period whose profile is not ready to match yet (no profile, not published, or missing location or details).",
  delta: "Compared with the same number of days just before, up to the same time of day.",
  needs: "People needed on open jobs, grouped by job role.",
  hiring: "MSMEs with at least one of these open jobs. One MSME can need several roles.",
  ways: "QR scan: scanned a QR code. Bot call: signed up on a call with the voice bot. Signed up themselves: no QR code and no call. Job posts and vacancies follow how the MSME joined.",
  throughQr: "The part of the number before it that came through a QR code.",
  withoutQr: "The rest: bot call, signed up themselves, bulk upload or not recorded. The two add up to the number before them.",
  wants: "Job seekers with a live profile who want each job role. One person can want several roles.",
} as const;

/** Open the records behind a number: the drawer of UnifiedBluedots. */
export type OpenNumber = (metric: Metric, title: string, expected?: number) => void;

export function Tip({ text, className }: { text: string; className?: string }) {
  // Opens on tap, not hover, so it works on a phone. The ::after ring gives a 44px target there without moving the layout.
  return <Popover><PopoverTrigger asChild><button type="button" aria-label="What this means" className={cn("relative inline-flex shrink-0 align-middle rounded-sm text-muted-foreground/70 after:absolute after:-inset-[15px] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:after:-inset-1", className)}><Info className="h-3.5 w-3.5" /></button></PopoverTrigger><PopoverContent className="w-auto max-w-xs text-xs leading-relaxed">{text}</PopoverContent></Popover>;
}

export function SectionCard({ title, aside, children, className }: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={cn("overflow-hidden rounded-md border bg-card", className)}>
    <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
      <h2 className="text-sm font-semibold">{title}</h2>{aside}
    </header>
    {children}
  </section>;
}

export function SectionError({ text, retry }: { text: string; retry: () => void }) {
  return <p role="alert" className="px-4 py-6 text-center text-sm text-muted-foreground">{text} <button type="button" onClick={retry} className="min-h-11 font-medium text-primary underline-offset-4 hover:underline md:min-h-0">Retry</button></p>;
}

type Figure = { label: string; help: string; value?: number; prev?: number; tone?: string; metric?: Metric };
/** A count that opens its records, when the page passes `onOpen`. The ::after box makes a 44px tap target on phones without changing line height. */
export function NumButton({ n, metric, title, onOpen, className }: { n: number; metric?: Metric; title: string; onOpen?: OpenNumber; className?: string }) {
  if (!onOpen || !metric) return <span className={className}>{fmt(n)}</span>;
  return <button type="button" onClick={() => onOpen(metric, title, n)} title="What this number is made of" className={cn("relative rounded tabular-nums after:absolute after:-inset-x-1 after:-inset-y-3 md:after:inset-0 underline decoration-dotted decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>{fmt(n)}</button>;
}

/** Parth's cards as a flow, one tab at a time: who joined, then what they posted or published. The last card has
 *  today's open count under it; red follow-up lists sit under the card they belong to. */
export function Headline({ total, prev, days, unlinked, failed, onOpen, view, today }: { total?: ArmCounts; prev?: ArmCounts; days: number | null; unlinked?: ArmCounts; failed: boolean; onOpen?: OpenNumber; view: "seeker" | "provider"; today?: ReactNode }) {
  const s = total?.seekers, e = total?.employers, p = total?.posts;
  const ps = prev?.seekers, pe = prev?.employers;
  // Red lists: the people and MSMEs a coordinator should follow up. They hold no mobiles, so they are not call lists.
  const call = (n: number, text: string, metric: "noLiveJob" | "noUsable") => n > 0 && <span className="mt-1 flex items-center gap-1">{onOpen
    ? <button type="button" onClick={() => onOpen(metric, `${text[0].toUpperCase()}${text.slice(1)}`, n)} className="-my-2 min-h-11 text-left text-[11px] font-semibold text-red-600 sm:text-xs underline-offset-4 hover:underline dark:text-red-400 md:my-0 md:min-h-0">{fmt(n)} {text} · <span className="whitespace-nowrap">See list</span></button>
    : <span className="text-xs font-semibold text-red-600 dark:text-red-400">{fmt(n)} {text}</span>}<Tip text={DEFINE[metric]} /></span>;
  // No comparison on posts and vacancies: earlier posts that closed since cannot be counted, so any change would look too good.
  const cards: (Figure & { foot?: ReactNode })[] = view === "provider" ? [
    { label: "MSMEs joined", help: DEFINE.joined, value: e?.joined, prev: pe?.joined, metric: "msmes", foot: e && call(e.joined - e.withLiveJob, e.joined - e.withLiveJob === 1 ? "has no live job" : "have no live job", "noLiveJob") },
    { label: "Job posts", help: DEFINE.periodLive, value: p?.periodLive, metric: "posts" },
    { label: "Vacancies", help: DEFINE.periodOpenings, value: p?.periodOpenings, metric: "vacancies", foot: today },
  ] : [
    { label: "Job seekers joined", help: DEFINE.signedUp, value: s?.signedUp, prev: ps?.signedUp, metric: "seekers", foot: s && call(s.signedUp - s.usable, s.signedUp - s.usable === 1 ? "has no usable profile" : "have no usable profile", "noUsable") },
    { label: "Joined and live now", help: DEFINE.live, value: s?.live, prev: ps?.live, metric: "live", foot: <>{s && <p className="mt-1 text-xs text-muted-foreground"><span className="font-medium text-foreground tabular-nums">{fmt(s.usable)}</span> with a usable <span className="whitespace-nowrap">profile{s.live ? <span title={`${fmt(s.usable)} ÷ ${fmt(s.live)} of those live now`}> ({Math.round(s.usable / s.live * 100)}%)</span> : null} <Tip text={DEFINE.usable} /></span></p>}{today}</> },
    { label: "Applied", help: DEFINE.applied, value: s?.applied, metric: "applied" },
  ];
  const u = unlinked && (view === "provider" ? unlinked.employers.joined : unlinked.seekers.signedUp) > 0 ? unlinked : null;
  return <div className="space-y-2">
    <div className="flex flex-col divide-y rounded-md border bg-card sm:flex-row sm:divide-x sm:divide-y-0">
      {cards.map(f => <div key={f.label} className="min-w-0 flex-1 px-4 py-3">
        <div className="flex items-center gap-1 text-xs text-muted-foreground sm:gap-1.5 sm:text-sm">{f.label}<Tip text={f.help} /></div>
        <div className="mt-1 text-2xl font-semibold tabular-nums">{f.value === undefined ? (failed ? "—" : <Skeleton className="h-8 w-20" />) : <NumButton n={f.value} metric={f.metric} title={f.label} onOpen={onOpen} />}</div>
        {f.value !== undefined && f.prev !== undefined && days ? <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums" title={DEFINE.delta}>{deltaText(f.value, f.prev, days)}</p> : null}
        {f.foot}
      </div>)}
    </div>
    {u && <p className="text-xs text-muted-foreground">Includes {fmt(view === "provider" ? u.employers.joined : u.seekers.signedUp)} {(view === "provider" ? u.employers.joined : u.seekers.signedUp) === 1 ? (view === "provider" ? "MSME" : "person") : view === "provider" ? "MSMEs" : "people"} with no coordinator on record.</p>}
  </div>;
}

const list = (parts: (string | false)[]) => parts.filter(Boolean).join("; ");
/** What the Top jobs table leaves out, in numbers: its vacancies plus these are the Vacancies card. */
export function topGapText(g?: TopGap): string | null {
  const text = g && list([
    g.noRole > 0 && `${fmt(g.noRole)} vacanc${g.noRole === 1 ? "y" : "ies"} in posts that name no job role`,
    g.smallerRoles > 0 && `${fmt(g.smallerRoles)} smaller job role${g.smallerRoles === 1 ? "" : "s"}${g.smaller > 0 ? ` with ${fmt(g.smaller)} vacanc${g.smaller === 1 ? "y" : "ies"}` : ""}`,
    g.seekersNoRole > 0 && `${fmt(g.seekersNoRole)} live job seeker${g.seekersNoRole === 1 ? "" : "s"} who named no job role`,
  ]);
  return text ? `Not in the Top jobs table: ${text}.` : null;
}
/** Live profiles and posts of the period that no zone row could take. */
export function zoneGapText(total: ArmCounts | undefined, zones: ZoneRow[]): string | null {
  if (!total) return null;
  const p = total.seekers.fields.total - zones.reduce((t, z) => t + z.liveProfiles, 0), j = total.posts.periodLive - zones.reduce((t, z) => t + z.livePosts, 0);
  const text = list([p > 0 && `${fmt(p)} live profile${p === 1 ? "" : "s"}`, j > 0 && `${fmt(j)} live job post${j === 1 ? "" : "s"}`]);
  return text ? `Not in any zone: ${text}. Their map point is missing, is still the default one, or is outside Ghaziabad.` : null;
}

/** The three cards, split by how people and MSMEs joined, for the place the page is on. Bulk upload and Not recorded show only when they hold something. */
export function WaysTable({ ways, view, open, note }: { ways: WayRow[]; view: "seeker" | "provider"; open: (w: WayRow) => OpenNumber; note?: string | null }) {
  const cols: { label: string; metric: Metric; of: (c: ArmCounts) => number }[] = view === "provider"
    ? [{ label: "MSMEs joined", metric: "msmes", of: c => c.employers.joined }, { label: "Job posts", metric: "posts", of: c => c.posts.periodLive }, { label: "Vacancies", metric: "vacancies", of: c => c.posts.periodOpenings }]
    : [{ label: "Job seekers joined", metric: "seekers", of: c => c.seekers.signedUp }, { label: "Joined and live now", metric: "live", of: c => c.seekers.live }, { label: "Applied", metric: "applied", of: c => c.seekers.applied }];
  const rows = ways.filter(w => (w.way !== "bulk" && w.way !== "other") || cols.some(c => c.of(w.c) > 0));
  return <SectionCard title={<span className="inline-flex items-center gap-1.5">How they joined<Tip text={DEFINE.ways} /></span>}>
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead className="bg-muted text-xs text-muted-foreground"><tr><th scope="col" className="px-4 py-2 text-left font-medium">Joined through</th>{cols.map(c => <th key={c.label} scope="col" className="px-2 py-2 text-right font-medium last:pr-4 sm:px-3">{c.label}</th>)}</tr></thead>
      <tbody>{rows.map(w => <tr key={w.way} className="border-t"><td className="px-4 py-2.5 font-medium">{w.name}</td>{cols.map(c => { const n = c.of(w.c); return <td key={c.label} className={cn("px-2 py-2.5 text-right tabular-nums last:pr-4 sm:px-3", !n && "text-muted-foreground")}>{n ? <NumButton n={n} metric={c.metric} title={c.label} onOpen={open(w)} /> : 0}</td>; })}</tr>)}</tbody>
    </table></div>
    {note && <p className="border-t px-4 py-2 text-xs text-muted-foreground">{note}</p>}
  </SectionCard>;
}

/** Top jobs and, on UP, Ghaziabad by zone, for the page's period; one zone pick drives both cards. */
export function TopJobsSection({ data, gap, zoneGap, zones, zoneTop, showZones, loading, error, retry, periodLabel, note, title = "Top jobs" }: { title?: string; data?: RoleRow[]; gap?: TopGap; zoneGap?: string | null; zones?: ZoneRow[] | null; zoneTop?: Record<string, RoleRow[]> | null; showZones: boolean; loading: boolean; error: boolean; retry: () => void; periodLabel: string; note?: string }) {
  const [zone, setZone] = useState<string | null>(null);
  const z = showZones ? zones : undefined;
  return <div className={cn("grid items-start gap-4", z && "lg:grid-cols-2")}>
    <TopJobsCard title={title} data={data} gap={gap} zoneTop={showZones ? zoneTop : undefined} zone={zone} setZone={setZone} loading={loading} error={error} retry={retry} note={note} />
    {z && <ZonesCard zones={z} gap={zoneGap} label={periodLabel} zone={zone} setZone={setZone} />}
  </div>;
}

const ROLE_COLS = [
  { key: "vacancies", label: "Vacancies", help: DEFINE.needs, of: (r: RoleRow) => Math.round(r.vacancies) },
  { key: "msmes", label: "MSMEs hiring", help: DEFINE.hiring, of: (r: RoleRow) => r.msmes },
  { key: "seekers", label: "Job seekers", help: DEFINE.wants, of: (r: RoleRow) => r.seekers },
] as const;
const ROLES_SHOWN = 10;
/** One row per role: vacancies, the people who want it, and how many people are missing. */
function TopJobsCard({ title, data, gap, zoneTop, zone, setZone, loading, error, retry, note }: { title: string; data?: RoleRow[]; gap?: TopGap; zoneTop?: Record<string, RoleRow[]> | null; zone: string | null; setZone: (z: string | null) => void; loading: boolean; error: boolean; retry: () => void; note?: string }) {
  const [sort, setSort] = useState<(typeof ROLE_COLS)[number]["key"]>("vacancies");
  const [all, setAll] = useState(false);
  const picked = zoneTop && zone ? zone : null;
  const by = ROLE_COLS.find(c => c.key === sort)!.of;
  const rows = [...((picked ? zoneTop![picked] : data) ?? [])].sort((a, b) => by(b) - by(a) || b.vacancies - a.vacancies || a.role.localeCompare(b.role));
  // Zones with something to show in this view; the picked one stays so it can be switched off.
  const chips = zoneTop ? Object.keys(zoneTop).filter(k => zoneTop[k].length || k === picked) : [];
  return <SectionCard title={title}>
    {chips.length > 0 && <div role="group" aria-label="Ghaziabad zone" className="flex flex-wrap gap-1.5 border-b px-4 py-2">
      {[[null, "All zones"] as const, ...chips.map(k => [k, k] as const)].map(([k, l]) => <button key={l} type="button" aria-pressed={picked === k} onClick={() => setZone(k)} className={cn("min-h-11 rounded-md border px-3 text-xs md:min-h-7", picked === k ? "border-foreground/60 font-semibold text-foreground" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
    </div>}
    {error && !data ? <SectionError text="Couldn't load top jobs." retry={retry} /> : loading && !data ? <div className="p-4"><Skeleton className="h-64" /></div>
      : !rows.length ? <p className="px-4 py-6 text-center text-sm text-muted-foreground">No jobs posted and no job seekers joined in this period.</p>
      : <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead className="bg-muted text-xs text-muted-foreground"><tr><th scope="col" className="px-4 py-2 text-left font-medium">Job</th>
          {ROLE_COLS.map(c => <th key={c.key} scope="col" aria-sort={sort === c.key ? "descending" : undefined} className={cn("px-2 py-2 text-right font-medium last:pr-4 sm:px-3", c.key === "msmes" && "hidden sm:table-cell")}><span className="inline-flex items-center gap-1"><button type="button" onClick={() => setSort(c.key)} title={`Sort by ${c.label.toLowerCase()}`} className={cn("min-h-11 hover:text-foreground md:min-h-0", sort === c.key && "font-semibold text-foreground")}>{c.label}{sort === c.key && <ArrowDown className="ml-0.5 inline h-3 w-3" aria-hidden />}</button><span className="hidden sm:inline-flex"><Tip text={c.help} /></span></span></th>)}
        </tr></thead>
        <tbody>{rows.slice(0, all ? undefined : ROLES_SHOWN).map(r => <tr key={r.role} className="border-t align-top">
          <td className="px-4 py-2.5">{r.names.length > 1 ? <details><summary className="ml-4 cursor-pointer list-outside font-medium">{r.role}</summary><p className="mt-1 text-[11px] text-muted-foreground">Includes: {r.names.slice(0, 12).join(", ")}{r.names.length > 12 ? ` and ${r.names.length - 12} more` : ""}</p></details> : <span className="ml-4 block font-medium">{r.role}</span>}</td>
          {ROLE_COLS.map(c => <td key={c.key} className={cn("px-2 py-2.5 text-right tabular-nums last:pr-4 sm:px-3", c.key === "msmes" && "hidden sm:table-cell", sort === c.key && "font-semibold")}>{fmt(c.of(r))}</td>)}
        </tr>)}</tbody>
      </table></div>}
    {rows.length > ROLES_SHOWN && <button type="button" onClick={() => setAll(!all)} className="min-h-11 w-full border-t px-4 text-left text-xs font-medium hover:underline md:min-h-9">{all ? `Show ${ROLES_SHOWN}` : `Show all ${rows.length}`}</button>}
    <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">Jobs posted in the period that are still open, and live job seekers who joined in it. Similar role names are merged; open a role to see the names it covers. A post naming several roles shares its vacancies between them.{picked ? ` Showing ${picked} only, placed by each profile's or post's own map point.` : topGapText(gap) ? ` ${topGapText(gap)}` : ""}{note ? ` ${note}` : ""}</p>
  </SectionCard>;
}

/** Ghaziabad by zone: open posts and live profiles of the period, placed by the dot's own location. */
function ZonesCard({ zones, gap, label, zone, setZone }: { zones: ZoneRow[]; gap?: string | null; label: string; zone: string | null; setZone: (z: string | null) => void }) {
  const sum = zones.reduce((t, z) => ({ p: t.p + z.liveProfiles, j: t.j + z.livePosts, o: t.o + z.openings }), { p: 0, j: 0, o: 0 });
  return <SectionCard title="Ghaziabad by zone" aside={<span className="text-[11px] text-muted-foreground">{label}</span>}>
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead className="bg-muted text-xs text-muted-foreground"><tr><th scope="col" className="px-4 py-2 text-left font-medium">Zone</th><th scope="col" className="px-3 py-2 text-right font-medium">Live profiles</th><th scope="col" className="px-3 py-2 text-right font-medium">Live job posts</th><th scope="col" className="px-4 py-2 text-right font-medium">Vacancies</th></tr></thead>
      <tbody>{zones.map(z => <tr key={z.zone} className={cn("border-t", zone === z.zone && "bg-primary/5")}><td className="px-4 py-1.5"><button type="button" onClick={() => setZone(zone === z.zone ? null : z.zone)} className="min-h-11 text-left underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-current md:min-h-0" title="Show this zone's top jobs">{z.zone}</button></td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(z.liveProfiles)}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(z.livePosts)}</td><td className="px-4 py-1.5 text-right tabular-nums">{fmt(z.openings)}</td></tr>)}</tbody>
      <tfoot className="border-t font-semibold"><tr><td className="px-4 py-1.5">Total</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum.p)}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum.j)}</td><td className="px-4 py-1.5 text-right tabular-nums">{fmt(sum.o)}</td></tr></tfoot>
    </table></div>
    <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">Placed by the profile's or post's own map point. {gap ? `${gap} ` : ""}"Zone not known" holds Ghaziabad points outside every zone; "Nearby districts" are Hapur and Baghpat. Click a zone to see its top jobs.</p>
  </SectionCard>;
}
