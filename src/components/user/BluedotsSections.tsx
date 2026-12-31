// Sections of My Blue Dots: the cards, top jobs and Ghaziabad zones, and the definitions behind every number.
import { Fragment, useState, type ReactNode } from "react";
import { ChevronRight, Info } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { ArmCounts } from "@/lib/district-extras.model";
import type { Metric, RoleRow, ZoneRow } from "@/lib/district-extras.functions";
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
  source: "Show only job seekers who joined this way: bot call, QR scan, bulk upload or signing up themselves.",
  area: "Each coordinator is placed in a district using their QR codes. You see Ghaziabad and the six other programme districts. Hapur and Baghpat count as Ghaziabad; all other districts are grouped as Other districts.",
  openPostsToday: "People needed on every job open on Blue Dots right now, whatever the period and whenever it was posted.",
  openProfilesToday: "Job seekers in this area with a profile employers can see right now, whenever they joined.",
  noLiveJob: "MSMEs that joined in this period but have no open job now. Open the list to call them.",
  noUsable: "People who joined in this period whose profile is not ready to match yet (no profile, not published, or missing location or details). Open the list to call them.",
  delta: "Compared with the same number of days just before, up to the same time of day. Jobs and vacancies count only posts still open today, so earlier posts that have closed since are missing.",
  needs: "People needed on open jobs, grouped by job role.",
  wants: "Job seekers with a live profile who want each job role. One person can want several roles.",
} as const;

/** Open the records behind a number: the drawer of UnifiedBluedots. */
export type OpenNumber = (metric: Metric, title: string, expected?: number) => void;

export function Tip({ text }: { text: string }) {
  return <Tooltip><TooltipTrigger asChild><button type="button" aria-label={text} className="inline-flex shrink-0 align-middle text-muted-foreground/70 hover:text-foreground"><Info className="h-3.5 w-3.5" /></button></TooltipTrigger><TooltipContent className="max-w-xs text-xs leading-relaxed">{text}</TooltipContent></Tooltip>;
}

export function SectionCard({ title, aside, children, className }: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={cn("overflow-hidden rounded-xl border bg-card", className)}>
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

/** Parth's cards as a flow, one tab at a time: who joined, then what they posted or published. The last card is the key
 *  number, with today's open count under it; red call lists sit under the card they belong to. */
export function Headline({ total, prev, days, unlinked, failed, onOpen, view, today, stack = false }: { total?: ArmCounts; prev?: ArmCounts; days: number | null; unlinked?: ArmCounts; failed: boolean; onOpen?: OpenNumber; view: "seeker" | "provider"; today?: ReactNode; /** Cards one under the other on phones, change line included. */ stack?: boolean }) {
  const s = total?.seekers, e = total?.employers, p = total?.posts;
  const ps = prev?.seekers, pe = prev?.employers, pp = prev?.posts;
  // Red call lists: the people and MSMEs a coordinator should phone this week.
  const call = (n: number, text: string, metric: "noLiveJob" | "noUsable") => n > 0 && <span className="mt-1 flex items-start gap-1">{onOpen
    ? <button type="button" onClick={() => onOpen(metric, `${text[0].toUpperCase()}${text.slice(1)}`, n)} className="min-h-11 text-left text-[11px] font-semibold text-red-600 sm:text-xs underline-offset-4 hover:underline dark:text-red-400 md:min-h-0">{fmt(n)} {text} · Call list</button>
    : <span className="text-xs font-semibold text-red-600 dark:text-red-400">{fmt(n)} {text}</span>}<Tip text={DEFINE[metric]} /></span>;
  const cards: (Figure & { key?: boolean; foot?: ReactNode })[] = view === "provider" ? [
    { label: "MSMEs joined", help: DEFINE.joined, value: e?.joined, prev: pe?.joined, metric: "msmes", foot: e && call(e.joined - e.withLiveJob, "have no live job", "noLiveJob") },
    { label: "Job posts", help: DEFINE.periodLive, value: p?.periodLive, prev: pp?.periodLive, metric: "posts" },
    { label: "Vacancies", help: DEFINE.periodOpenings, value: p?.periodOpenings, prev: pp?.periodOpenings, metric: "vacancies", key: true, foot: today },
  ] : [
    { label: "Job seekers joined", help: DEFINE.signedUp, value: s?.signedUp, prev: ps?.signedUp, metric: "seekers", foot: s && call(s.signedUp - s.usable, "have no usable profile", "noUsable") },
    { label: "Live job seekers", help: DEFINE.live, value: s?.live, prev: ps?.live, metric: "live", key: true, foot: <>{s && <p className="mt-1 text-xs text-muted-foreground"><span className="font-medium text-foreground tabular-nums">{fmt(s.usable)}</span> with a usable profile{s.live ? <span title={`${fmt(s.usable)} ÷ ${fmt(s.live)} live job seekers`}> ({Math.round(s.usable / s.live * 100)}%)</span> : null}<Tip text={DEFINE.usable} /></p>}{today}</> },
  ];
  const u = unlinked && (unlinked.seekers.signedUp || unlinked.employers.joined) ? unlinked : null;
  return <div className={stack ? "flex flex-col gap-2" : "space-y-2"}>
    <div className={cn("flex items-stretch gap-1 sm:gap-2", stack && "flex-1 flex-col gap-2 sm:flex-row")}>
      {cards.map((f, i) => <Fragment key={f.label}>{i > 0 && <ChevronRight aria-hidden className={cn("h-4 w-4 shrink-0 self-center text-muted-foreground/60", stack && "hidden sm:block")} />}<div className={cn("min-w-0 flex-1 rounded-xl border px-2.5 py-2 sm:px-4 sm:py-3", f.key ? "border-primary/30 bg-primary/5" : "bg-card")}>
        <div className="flex items-center gap-1 text-xs text-muted-foreground sm:gap-1.5 sm:text-sm">{f.label}<Tip text={f.help} /></div>
        <div className={cn("mt-1 text-xl font-bold tabular-nums sm:text-3xl", f.key && "text-primary")}>{f.value === undefined ? (failed ? "—" : <Skeleton className="h-8 w-20" />) : <NumButton n={f.value} metric={f.metric} title={f.label} onOpen={onOpen} compact />}</div>
        {f.value !== undefined && f.prev !== undefined && days ? <p className={cn("mt-0.5 text-[11px] text-muted-foreground tabular-nums", !stack && "hidden sm:block")} title={DEFINE.delta}>{deltaText(f.value, f.prev, days)}</p> : null}
        {f.foot}
      </div></Fragment>)}
    </div>
    {u && <p className="text-xs text-muted-foreground">Includes {fmt(view === "provider" ? u.employers.joined : u.seekers.signedUp)} {view === "provider" ? "MSMEs" : "people"} with no coordinator on record.</p>}
  </div>;
}

/** Top roles: what employers need against what job seekers want, in the period or open today. */
type When = "period" | "open";
/** Top jobs and, on UP, Ghaziabad by zone: one "New in / All open now" switch and one zone pick drive both cards. */
/** District chips in Top jobs: the page's own District filter, so picking one narrows every tab. */
export type DistrictChips = { options: [string, string][]; value: string; onPick: (v: string) => void };
export function TopJobsSection({ data, zones, zoneTop, showZones, loading, error, retry, periodLabel, note, districts }: { data?: { period: RoleRow[]; open: RoleRow[] }; zones?: { period: ZoneRow[]; open: ZoneRow[] } | null; zoneTop?: { period: Record<string, RoleRow[]>; open: Record<string, RoleRow[]> } | null; showZones: boolean; loading: boolean; error: boolean; retry: () => void; periodLabel: string; note?: string; districts?: DistrictChips }) {
  const [when, setWhen] = useState<When>("period");
  const [zone, setZone] = useState<string | null>(null);
  const z = showZones ? zones?.[when] : undefined;
  return <div className={cn("grid gap-4", z && "lg:grid-cols-2")}>
    <TopJobsCard data={data} zoneTop={showZones ? zoneTop?.[when] : undefined} zone={zone} setZone={setZone} when={when} setWhen={setWhen} loading={loading} error={error} retry={retry} periodLabel={periodLabel} note={note} districts={districts} />
    {z && <ZonesCard zones={z} label={when === "period" ? `new in ${periodLabel}` : "open today"} zone={zone} setZone={setZone} />}
  </div>;
}

function TopJobsCard({ data, zoneTop, zone, setZone, when, setWhen, loading, error, retry, periodLabel, note, districts }: { data?: { period: RoleRow[]; open: RoleRow[] }; zoneTop?: Record<string, RoleRow[]>; zone: string | null; setZone: (z: string | null) => void; when: When; setWhen: (w: When) => void; loading: boolean; error: boolean; retry: () => void; periodLabel: string; note?: string; districts?: DistrictChips }) {
  const picked = zoneTop && zone ? zone : null;
  const rows = (picked ? zoneTop![picked] : data?.[when]) ?? [];
  // Zones with something to show in this view; the picked one stays so it can be switched off.
  const chips = zoneTop ? Object.keys(zoneTop).filter(k => zoneTop[k].length || k === picked) : [];
  const list = (key: "vacancies" | "seekers", head: string, unit: string) => {
    const top = rows.filter(r => r[key] > 0).sort((a, b) => b[key] - a[key] || a.role.localeCompare(b.role)).slice(0, 5);
    const max = top[0]?.[key] ?? 0;
    return <div className="min-w-0">
      <h3 className="mb-2 flex items-center gap-1 text-xs font-semibold text-muted-foreground">{head}<Tip text={key === "vacancies" ? DEFINE.needs : DEFINE.wants} /></h3>
      {!top.length ? <p className="text-xs text-muted-foreground">None in this {when === "period" ? "period" : "view"}.</p> : <ol className="space-y-2">{top.map(r => <li key={r.role}>
        <details className="group">
          <summary className="flex cursor-pointer list-none items-baseline justify-between gap-2 text-sm"><span className="truncate">{r.role}</span><span className="shrink-0 tabular-nums text-muted-foreground">{fmt(Math.round(r[key]))} {unit}</span></summary>
          <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${max ? Math.max(4, (r[key] / max) * 100) : 0}%` }} /></div>
          {r.names.length > 1 && <p className="mt-1 text-[11px] text-muted-foreground">Includes: {r.names.slice(0, 12).join(", ")}{r.names.length > 12 ? ` and ${r.names.length - 12} more` : ""}</p>}
        </details>
      </li>)}</ol>}
    </div>;
  };
  return <SectionCard title="Top jobs" aside={<div role="group" aria-label="Which jobs" className="inline-flex rounded-md border p-0.5 text-xs">
    {([["period", `New in ${periodLabel}`], ["open", "All open now"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={when === k} onClick={() => setWhen(k)} className={cn("min-h-11 rounded px-2 md:min-h-7", when === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
  </div>}>
    {districts && districts.options.length > 1 && <div role="group" aria-label="District" className="flex flex-wrap gap-1.5 border-b px-4 py-2">
      {districts.options.map(([k, l]) => <button key={k} type="button" aria-pressed={districts.value === k} onClick={() => districts.onPick(k)} className={cn("min-h-11 rounded-full border px-3 text-xs md:min-h-7", districts.value === k ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
    </div>}
    {chips.length > 0 && <div role="group" aria-label="Ghaziabad zone" className="flex flex-wrap gap-1.5 border-b px-4 py-2">
      {[[null, "All zones"] as const, ...chips.map(k => [k, k] as const)].map(([k, l]) => <button key={l} type="button" aria-pressed={picked === k} onClick={() => setZone(k)} className={cn("min-h-11 rounded-full border px-3 text-xs md:min-h-7", picked === k ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
    </div>}
    {error && !data ? <SectionError text="Couldn't load top jobs." retry={retry} /> : loading && !data ? <div className="grid gap-4 p-4 sm:grid-cols-2"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
      : <div className="grid gap-6 p-4 sm:grid-cols-2">{list("vacancies", "Employers need", "openings")}{list("seekers", "Job seekers want", "people")}</div>}
    <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">Similar role names are merged; open a role to see the names it covers. A post naming several roles shares its openings between them.{picked ? ` Showing ${picked} only, placed by each profile's or post's own map point.` : note ? ` ${note}` : ""}</p>
  </SectionCard>;
}

/** Ghaziabad by zone: open posts and live profiles today, placed by the dot's own location. */
function ZonesCard({ zones, label, zone, setZone }: { zones: ZoneRow[]; label: string; zone: string | null; setZone: (z: string | null) => void }) {
  const sum = zones.reduce((t, z) => ({ p: t.p + z.liveProfiles, j: t.j + z.livePosts, o: t.o + z.openings }), { p: 0, j: 0, o: 0 });
  return <SectionCard title="Ghaziabad by zone" aside={<span className="text-[11px] text-muted-foreground">{label}</span>}>
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th scope="col" className="px-4 py-2 text-left font-medium">Zone</th><th scope="col" className="px-3 py-2 text-right font-medium">Live profiles</th><th scope="col" className="px-3 py-2 text-right font-medium">Live job posts</th><th scope="col" className="px-4 py-2 text-right font-medium">Openings</th></tr></thead>
      <tbody>{zones.map(z => <tr key={z.zone} className={cn("border-t", zone === z.zone && "bg-primary/5")}><td className="px-4 py-1.5"><button type="button" onClick={() => setZone(zone === z.zone ? null : z.zone)} className="min-h-11 text-left hover:underline md:min-h-0" title="Show this zone's top jobs">{z.zone}</button></td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(z.liveProfiles)}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(z.livePosts)}</td><td className="px-4 py-1.5 text-right tabular-nums">{fmt(z.openings)}</td></tr>)}</tbody>
      <tfoot className="border-t font-semibold"><tr><td className="px-4 py-1.5">Total</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum.p)}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum.j)}</td><td className="px-4 py-1.5 text-right tabular-nums">{fmt(sum.o)}</td></tr></tfoot>
    </table></div>
    <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">Placed by the profile's or post's own map point. Dots still on the default location are left out; "Zone not known" holds Ghaziabad points outside every zone; "Nearby districts" are Hapur and Baghpat. Click a zone to see its top jobs.</p>
  </SectionCard>;
}
