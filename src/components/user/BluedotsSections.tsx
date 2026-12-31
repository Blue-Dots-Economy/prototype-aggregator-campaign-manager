// Sections of My Blue Dots: the cards, top jobs and Ghaziabad zones, and the definitions behind every number.
import { useState, type ReactNode } from "react";
import { ArrowDown, Info } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { ArmCounts } from "@/lib/district-extras.model";
import type { Metric, RoleRow, ZoneRow } from "@/lib/district-extras.functions";
import { shortOf } from "@/lib/bluedots-records.model";
import { deltaText } from "./bluedots-metrics";

const fmt = (n: number) => n.toLocaleString("en-IN");

/** Plain-language meaning of every figure; the same text in the headline, funnel, table and the notes. */
export const DEFINE = {
  signedUp: "People who signed up in the period, by any route (bot call, QR scan, bulk upload, self sign-up). Each person counted once.",
  started: "Of those, people who started a job profile (live or draft).",
  live: "People who joined in this period and have a profile employers can see right now. Someone with two profiles counts once.",
  drafts: "People who started a profile but have not published it yet.",
  applied: "People who joined in this period and have applied to at least one job (at any time).",
  livePct: "Live ÷ Signed up in the same row.",
  joined: "Shops and small businesses (MSMEs) that signed up in this period. Each one counted once.",
  withLiveJob: "Of those MSMEs, how many have at least one job open right now.",
  periodLive: "Jobs posted in this period that are open now, by any MSME in this area (also ones that joined earlier). Unpublished and closed jobs are left out.",
  periodOpenings: "How many people those open jobs need in total. One job can need several people.",
  periodLocated: "Share of those live jobs that carry a real location instead of the default one.",
  fields: "Share of live profiles with each field filled. Counts profiles, so one person with two live profiles counts twice.",
  usable: "A live profile with a real location plus a job role, education or experience, so it can be matched to jobs.",
  minSchema: "A job post that has all five: job role, company name, real location, number of people needed and pay.",
  period: "Shows people and MSMEs who joined, and jobs posted, between these dates. The 'today' numbers ignore it.",
  source: "Show only job seekers who joined this way: bot call, QR scan, bulk upload or signing up themselves. It never changes the numbers about jobs.",
  area: "Each coordinator is placed in a district using their QR codes. You see Ghaziabad and the six other programme districts. Hapur and Baghpat count as Ghaziabad; all other districts are grouped as Other districts.",
  noQr: "Everyone else, including anyone whose QR code is no longer listed, is under 'Not from a QR code', so the counts add up to the Total.",
  openPostsToday: "People needed on every job open on Blue Dots right now, whatever the period and whenever it was posted.",
  openProfilesToday: "Job seekers in this area with a profile employers can see right now, whenever they joined.",
  noLiveJob: "MSMEs that joined in this period but have no open job now.",
  noUsable: "People who joined in this period whose profile is not ready to match yet (no profile, not published, or missing location or details).",
  delta: "Compared with the same number of days just before, up to the same time of day.",
  needs: "People needed on open jobs, grouped by job role.",
  short: "Vacancies minus the job seekers who want that job. One person can want several jobs, so the real shortage can be bigger.",
  wants: "Job seekers with a live profile who want each job role. One person can want several roles.",
} as const;

/** Open the records behind a number: the drawer of UnifiedBluedots. */
export type OpenNumber = (metric: Metric, title: string, expected?: number) => void;

export function Tip({ text }: { text: string }) {
  return <Tooltip><TooltipTrigger asChild><button type="button" aria-label={text} className="inline-flex shrink-0 align-middle text-muted-foreground/70 hover:text-foreground"><Info className="h-3.5 w-3.5" /></button></TooltipTrigger><TooltipContent className="max-w-xs text-xs leading-relaxed">{text}</TooltipContent></Tooltip>;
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
/** A count that opens its records, when the page passes `onOpen`. */
// Big numbers in lakh/crore (12K, 3.5L, 2.3Cr); the exact figure shows on hover.
const compactFmt = (n: number) => n < 10_000 ? fmt(n) : n.toLocaleString("en-IN", { notation: "compact", maximumFractionDigits: 1 });
export function NumButton({ n, metric, title, onOpen, className, compact }: { n: number; metric?: Metric; title: string; onOpen?: OpenNumber; className?: string; compact?: boolean }) {
  const text = compact ? compactFmt(n) : fmt(n);
  if (!onOpen || !metric) return <span className={className} title={text !== fmt(n) ? fmt(n) : undefined}>{text}</span>;
  return <button type="button" onClick={() => onOpen(metric, title, n)} title={text !== fmt(n) ? `${fmt(n)}: what this number is made of` : "What this number is made of"} className={cn("rounded tabular-nums underline decoration-dotted decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>{text}</button>;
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
    { label: "MSMEs joined", help: DEFINE.joined, value: e?.joined, prev: pe?.joined, metric: "msmes", foot: e && call(e.joined - e.withLiveJob, "have no live job", "noLiveJob") },
    { label: "Job posts", help: DEFINE.periodLive, value: p?.periodLive, metric: "posts" },
    { label: "Vacancies", help: DEFINE.periodOpenings, value: p?.periodOpenings, metric: "vacancies", foot: today },
  ] : [
    { label: "Job seekers joined", help: DEFINE.signedUp, value: s?.signedUp, prev: ps?.signedUp, metric: "seekers", foot: s && call(s.signedUp - s.usable, "have no usable profile", "noUsable") },
    { label: "Joined and live now", help: DEFINE.live, value: s?.live, prev: ps?.live, metric: "live", foot: <>{s && <p className="mt-1 text-xs text-muted-foreground"><span className="font-medium text-foreground tabular-nums">{fmt(s.usable)}</span> with a usable <span className="whitespace-nowrap">profile{s.live ? <span title={`${fmt(s.usable)} ÷ ${fmt(s.live)} of those live now`}> ({Math.round(s.usable / s.live * 100)}%)</span> : null} <Tip text={DEFINE.usable} /></span></p>}{today}</> },
    { label: "Applied", help: DEFINE.applied, value: s?.applied, metric: "applied" },
  ];
  const u = unlinked && (view === "provider" ? unlinked.employers.joined : unlinked.seekers.signedUp) > 0 ? unlinked : null;
  return <div className="space-y-2">
    <div className="flex flex-col divide-y rounded-md border bg-card sm:flex-row sm:divide-x sm:divide-y-0">
      {cards.map(f => <div key={f.label} className="min-w-0 flex-1 px-4 py-3">
        <div className="flex items-center gap-1 text-xs text-muted-foreground sm:gap-1.5 sm:text-sm">{f.label}<Tip text={f.help} /></div>
        <div className="mt-1 text-2xl font-semibold tabular-nums">{f.value === undefined ? (failed ? "—" : <Skeleton className="h-8 w-20" />) : <NumButton n={f.value} metric={f.metric} title={f.label} onOpen={onOpen} compact />}</div>
        {f.value !== undefined && f.prev !== undefined && days ? <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums" title={DEFINE.delta}>{deltaText(f.value, f.prev, days)}</p> : null}
        {f.foot}
      </div>)}
    </div>
    {u && <p className="text-xs text-muted-foreground">Includes {fmt(view === "provider" ? u.employers.joined : u.seekers.signedUp)} {view === "provider" ? "MSMEs" : "people"} with no coordinator on record.</p>}
  </div>;
}

/** Top jobs and, on UP, Ghaziabad by zone, for the page's period; one zone pick drives both cards. */
export function TopJobsSection({ data, zones, zoneTop, showZones, loading, error, retry, periodLabel, note }: { data?: RoleRow[]; zones?: ZoneRow[] | null; zoneTop?: Record<string, RoleRow[]> | null; showZones: boolean; loading: boolean; error: boolean; retry: () => void; periodLabel: string; note?: string }) {
  const [zone, setZone] = useState<string | null>(null);
  const z = showZones ? zones : undefined;
  return <div className={cn("grid items-start gap-4", z && "lg:grid-cols-2")}>
    <TopJobsCard data={data} zoneTop={showZones ? zoneTop : undefined} zone={zone} setZone={setZone} loading={loading} error={error} retry={retry} note={note} />
    {z && <ZonesCard zones={z} label={periodLabel} zone={zone} setZone={setZone} />}
  </div>;
}

const ROLE_COLS = [
  { key: "vacancies", label: "Vacancies", help: DEFINE.needs, of: (r: RoleRow) => Math.round(r.vacancies) },
  { key: "seekers", label: "Job seekers", help: DEFINE.wants, of: (r: RoleRow) => r.seekers },
  { key: "short", label: "Shortage", help: DEFINE.short, of: shortOf },
] as const;
const ROLES_SHOWN = 10;
/** One row per role: vacancies, the people who want it, and how many people are missing. */
function TopJobsCard({ data, zoneTop, zone, setZone, loading, error, retry, note }: { data?: RoleRow[]; zoneTop?: Record<string, RoleRow[]> | null; zone: string | null; setZone: (z: string | null) => void; loading: boolean; error: boolean; retry: () => void; note?: string }) {
  const [sort, setSort] = useState<(typeof ROLE_COLS)[number]["key"]>("vacancies");
  const [all, setAll] = useState(false);
  const picked = zoneTop && zone ? zone : null;
  const by = ROLE_COLS.find(c => c.key === sort)!.of;
  const rows = [...((picked ? zoneTop![picked] : data) ?? [])].sort((a, b) => by(b) - by(a) || b.vacancies - a.vacancies || a.role.localeCompare(b.role));
  // Zones with something to show in this view; the picked one stays so it can be switched off.
  const chips = zoneTop ? Object.keys(zoneTop).filter(k => zoneTop[k].length || k === picked) : [];
  return <SectionCard title="Top jobs">
    {chips.length > 0 && <div role="group" aria-label="Ghaziabad zone" className="flex flex-wrap gap-1.5 border-b px-4 py-2">
      {[[null, "All zones"] as const, ...chips.map(k => [k, k] as const)].map(([k, l]) => <button key={l} type="button" aria-pressed={picked === k} onClick={() => setZone(k)} className={cn("min-h-11 rounded-md border px-3 text-xs md:min-h-7", picked === k ? "border-foreground/60 font-semibold text-foreground" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
    </div>}
    {error && !data ? <SectionError text="Couldn't load top jobs." retry={retry} /> : loading && !data ? <div className="p-4"><Skeleton className="h-64" /></div>
      : !rows.length ? <p className="px-4 py-6 text-center text-sm text-muted-foreground">No jobs posted and no job seekers joined in this period.</p>
      : <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead className="bg-muted text-xs text-muted-foreground"><tr><th scope="col" className="px-4 py-2 text-left font-medium">Job</th>
          {ROLE_COLS.map(c => <th key={c.key} scope="col" aria-sort={sort === c.key ? "descending" : undefined} className="px-2 py-2 text-right font-medium last:pr-4 sm:px-3"><span className="inline-flex items-center gap-1"><button type="button" onClick={() => setSort(c.key)} title={`Sort by ${c.label.toLowerCase()}`} className={cn("min-h-11 hover:text-foreground md:min-h-0", sort === c.key && "font-semibold text-foreground")}>{c.label}{sort === c.key && <ArrowDown className="ml-0.5 inline h-3 w-3" aria-hidden />}</button><span className="hidden sm:inline-flex"><Tip text={c.help} /></span></span></th>)}
        </tr></thead>
        <tbody>{rows.slice(0, all ? undefined : ROLES_SHOWN).map(r => <tr key={r.role} className="border-t align-top">
          <td className="px-4 py-2.5">{r.names.length > 1 ? <details><summary className="ml-4 cursor-pointer list-outside font-medium">{r.role}</summary><p className="mt-1 text-[11px] text-muted-foreground">Includes: {r.names.slice(0, 12).join(", ")}{r.names.length > 12 ? ` and ${r.names.length - 12} more` : ""}</p></details> : <span className="ml-4 block font-medium">{r.role}</span>}</td>
          {ROLE_COLS.map(c => <td key={c.key} className={cn("px-2 py-2.5 text-right tabular-nums last:pr-4 sm:px-3", sort === c.key && "font-semibold")}>{c.key === "short" && !c.of(r) ? <span className="font-normal text-muted-foreground">Enough</span> : fmt(c.of(r))}</td>)}
        </tr>)}</tbody>
      </table></div>}
    {rows.length > ROLES_SHOWN && <button type="button" onClick={() => setAll(!all)} className="min-h-11 w-full border-t px-4 text-left text-xs font-medium hover:underline md:min-h-9">{all ? `Show ${ROLES_SHOWN}` : `Show all ${rows.length}`}</button>}
    <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">Jobs posted in the period that are still open, and live job seekers who joined in it. Shortage is vacancies minus the job seekers who want that job. Similar role names are merged; open a role to see the names it covers. A post naming several roles shares its vacancies between them.{picked ? ` Showing ${picked} only, placed by each profile's or post's own map point.` : ""}{note ? ` ${note}` : ""}</p>
  </SectionCard>;
}

/** Ghaziabad by zone: open posts and live profiles of the period, placed by the dot's own location. */
function ZonesCard({ zones, label, zone, setZone }: { zones: ZoneRow[]; label: string; zone: string | null; setZone: (z: string | null) => void }) {
  const sum = zones.reduce((t, z) => ({ p: t.p + z.liveProfiles, j: t.j + z.livePosts, o: t.o + z.openings }), { p: 0, j: 0, o: 0 });
  return <SectionCard title="Ghaziabad by zone" aside={<span className="text-[11px] text-muted-foreground">{label}</span>}>
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead className="bg-muted text-xs text-muted-foreground"><tr><th scope="col" className="px-4 py-2 text-left font-medium">Zone</th><th scope="col" className="px-3 py-2 text-right font-medium">Live profiles</th><th scope="col" className="px-3 py-2 text-right font-medium">Live job posts</th><th scope="col" className="px-4 py-2 text-right font-medium">Vacancies</th></tr></thead>
      <tbody>{zones.map(z => <tr key={z.zone} className={cn("border-t", zone === z.zone && "bg-primary/5")}><td className="px-4 py-1.5"><button type="button" onClick={() => setZone(zone === z.zone ? null : z.zone)} className="min-h-11 text-left underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-current md:min-h-0" title="Show this zone's top jobs">{z.zone}</button></td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(z.liveProfiles)}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(z.livePosts)}</td><td className="px-4 py-1.5 text-right tabular-nums">{fmt(z.openings)}</td></tr>)}</tbody>
      <tfoot className="border-t font-semibold"><tr><td className="px-4 py-1.5">Total</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum.p)}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum.j)}</td><td className="px-4 py-1.5 text-right tabular-nums">{fmt(sum.o)}</td></tr></tfoot>
    </table></div>
    <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">Placed by the profile's or post's own map point. Points outside Ghaziabad and dots still on the default location are left out, so this can be less than the cards; "Zone not known" holds Ghaziabad points outside every zone; "Nearby districts" are Hapur and Baghpat. Click a zone to see its top jobs.</p>
  </SectionCard>;
}
