// Sections of My Blue Dots above the breakdown table: headline, trend, needs attention, and the notes on what each number means.
import { useEffect, useState, type ReactNode } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";
import { ChevronDown, Info } from "lucide-react";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { ArmCounts, Trend } from "@/lib/district-extras.model";
import type { Metric, RoleRow, ZoneRow } from "@/lib/district-extras.functions";
import { deltaText } from "./bluedots-metrics";

const fmt = (n: number) => n.toLocaleString("en-IN");

/** Plain-language meaning of every figure; the same text in the headline, funnel, table and the notes. */
export const DEFINE = {
  signedUp: "People who signed up in the period, by any route (bot call, QR scan, bulk upload, self sign-up). Each person counted once.",
  started: "Of those, people who started a job profile (live or draft).",
  live: "Of those, people with a live profile: published, visible to employers and matched to jobs. Counts people, not profiles.",
  drafts: "Of those, people who started a profile but have not published it yet.",
  applied: "Of those, people who applied to at least one job, at any time.",
  livePct: "Live ÷ Signed up in the same row.",
  joined: "MSMEs (shops, small businesses, companies) that signed up in the period. Each business counted once.",
  withLiveJob: "Of the MSMEs that joined in the period, those with at least one live job right now.",
  periodLive: "Live jobs created in the period by any MSME in scope, whenever the MSME joined.",
  periodOpenings: "People wanted on those live jobs. One job can ask for several people.",
  periodLocated: "Share of those live jobs that carry a real location instead of the default one.",
  fields: "Share of live profiles with each field filled. Counts profiles, so one person with two live profiles counts twice.",
  usable: "A live profile with a real location plus at least one of job role, education or experience. Employers can match it to a job.",
  openToday: "Whatever the period: openings on every job post live on the DPG today, and every live profile of the people in scope.",
  minSchema: "A live job post with all of: job role, company name, real location, number of openings and pay.",
  bigEmployers: "Companies whose job posts ask for 100 or more people in total (company names matched with Ltd, Pvt and similar words removed). Their bulk hiring can hide what small MSMEs post.",
  jobstack: "Seekers and MSMEs bulk-loaded from JobStack in February 2026, with their posts.",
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

/** A count that opens its records, when the page passes `onOpen`. */
export function NumButton({ n, metric, title, onOpen, className }: { n: number; metric?: Metric; title: string; onOpen?: OpenNumber; className?: string }) {
  if (!onOpen || !metric) return <span className={className}>{fmt(n)}</span>;
  return <button type="button" onClick={() => onOpen(metric, title, n)} title="What this number is made of" className={cn("rounded tabular-nums underline decoration-dotted decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>{fmt(n)}</button>;
}
/** Big numbers on the cards: 2-3 digits in lakh/crore (12.3L), exact value on hover. */
const compact = (n: number) => n < 10_000 ? fmt(n) : n.toLocaleString("en-IN", { notation: "compact", maximumFractionDigits: 1 });
type Step = { label: string; help: string; n: number; metric?: Metric };
/** One side of the summary: the number that matters, its change, and the short funnel behind it. */
function SummaryCard({ title, big, bigLabel, bigHelp, bigMetric, prevBig, days, steps, foot, tone, failed, onOpen }: {
  title: string; big?: number; bigLabel: string; bigHelp: string; bigMetric?: Metric; prevBig?: number; days: number | null;
  steps?: Step[]; foot?: ReactNode; tone: string; failed: boolean; onOpen?: OpenNumber;
}) {
  const top = steps?.[0]?.n ?? 0;
  return <section className="flex flex-col rounded-xl border bg-card">
    <div className="px-5 pt-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="mt-2 flex items-baseline gap-2">
        <span className={cn("text-4xl font-bold tabular-nums", tone)} title={big !== undefined ? fmt(big) : undefined}>
          {big === undefined ? (failed ? "—" : <Skeleton className="inline-block h-9 w-24" />) : onOpen && bigMetric ? <button type="button" onClick={() => onOpen(bigMetric, bigLabel, big)} className="rounded underline decoration-dotted decoration-muted-foreground/40 underline-offset-8 hover:decoration-current">{compact(big)}</button> : compact(big)}
        </span>
        <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">{bigLabel}<Tip text={bigHelp} /></span>
      </div>
      <p className="mt-1 min-h-4 text-xs text-muted-foreground tabular-nums">{big !== undefined && prevBig !== undefined && days ? deltaText(big, prevBig, days) : null}</p>
    </div>
    <ol className="mt-3 space-y-2 px-5 pb-4">
      {(steps ?? []).map((st, i) => <li key={st.label} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1 text-muted-foreground">{st.label}<Tip text={st.help} /></span>
        <span className="tabular-nums"><NumButton n={st.n} metric={st.metric} title={st.label} onOpen={onOpen} />{i > 0 && <span className="ml-1.5 text-xs text-muted-foreground">{top ? Math.round(st.n / top * 100) : 0}%</span>}</span>
        <div className="col-span-2 h-1.5 rounded-full bg-muted"><div className={cn("h-1.5 rounded-full", i === 0 ? "bg-muted-foreground/40" : "bg-primary")} style={{ width: `${top ? Math.max(st.n ? 2 : 0, st.n / top * 100) : 0}%` }} /></div>
      </li>)}
      {!steps && !failed && <li><Skeleton className="h-16 w-full" /></li>}
    </ol>
    {foot && <div className="mt-auto flex flex-wrap gap-x-5 gap-y-1 border-t px-5 py-2.5 text-xs">{foot}</div>}
  </section>;
}

/** The first screen: one number per side, its change against the window before, and the funnel behind it. */
export function Headline({ total, prev, days, unlinked, failed, onOpen }: { total?: ArmCounts; prev?: ArmCounts; days: number | null; unlinked?: ArmCounts; failed: boolean; onOpen?: OpenNumber }) {
  const s = total?.seekers, e = total?.employers, p = total?.posts;
  // Red call lists: the people and MSMEs a coordinator should phone this week.
  const call = (n: number, text: string, metric: Metric) => n > 0 && <span className="text-red-600 dark:text-red-400">{fmt(n)} {text} · {onOpen ? <button type="button" onClick={() => onOpen(metric, `${text[0].toUpperCase()}${text.slice(1)}`, n)} className="min-h-11 font-medium underline underline-offset-4 md:min-h-0">Call list</button> : "call them"}</span>;
  const u = unlinked && (unlinked.seekers.signedUp || unlinked.employers.joined) ? unlinked : null;
  return <div className="space-y-2">
    <div className="grid gap-4 lg:grid-cols-2">
      <SummaryCard title="Job seekers" big={s?.live} bigLabel="live Blue Dots" bigHelp={DEFINE.live} bigMetric="live" prevBig={prev?.seekers.live} days={days} tone="text-emerald-600 dark:text-emerald-400" failed={failed} onOpen={onOpen}
        steps={s && [{ label: "Signed up", help: DEFINE.signedUp, n: s.signedUp, metric: "seekers" }, { label: "Live profile", help: DEFINE.live, n: s.live, metric: "live" }, { label: "Applied to a job", help: DEFINE.applied, n: s.applied, metric: "applied" }]}
        foot={s && call(s.signedUp - s.usable, "have no usable profile", "noUsable")} />
      <SummaryCard title="MSMEs and jobs" big={p?.periodOpenings} bigLabel="open positions" bigHelp={DEFINE.periodOpenings} bigMetric="posts" prevBig={prev?.posts.periodOpenings} days={days} tone="text-blue-600 dark:text-blue-400" failed={failed} onOpen={onOpen}
        steps={e && p && [{ label: "MSMEs joined", help: DEFINE.joined, n: e.joined, metric: "msmes" }, { label: "With a live job", help: DEFINE.withLiveJob, n: e.withLiveJob, metric: "withLive" }]}
        foot={e && p && <><span className="text-muted-foreground"><NumButton n={p.periodLive} metric="posts" title="Live jobs posted" onOpen={onOpen} /> live jobs posted</span>{call(e.joined - e.withLiveJob, "have no live job", "noLiveJob")}</>} />
    </div>
    {u && <p className="text-xs text-muted-foreground">Includes {fmt(u.seekers.signedUp)} people and {fmt(u.employers.joined)} MSMEs not linked to an organisation.</p>}
  </div>;
}

const TREND_CONFIG = {
  live: { label: "Live", color: "var(--chart-1)" },
  draft: { label: "Draft", color: "var(--chart-2)" },
  other: { label: "No profile yet", color: "var(--muted-foreground)" },
  msmes: { label: "MSMEs joined", color: "var(--chart-3)" },
} satisfies ChartConfig;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const tick = (key: string, unit: Trend["unit"]) => { const [y, m, d] = key.split("-").map(Number); return unit === "month" ? `${MONTHS[m - 1]} ${String(y).slice(2)}` : `${d} ${MONTHS[m - 1]}`; };
function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => { setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  return reduce;
}

/** Section 2: sign-ups per day, week or month, split by where each person's profile is now, plus new MSMEs. */
export function TrendCard({ trend, loading, error, retry, className }: { trend?: Trend; loading: boolean; error: boolean; retry: () => void; className?: string }) {
  const reduce = useReducedMotion();
  const unit = trend?.unit ?? "day";
  const empty = !!trend && trend.points.every(p => !p.live && !p.draft && !p.other && !p.msmes);
  return <SectionCard className={className} title={`Sign-ups per ${unit}`} aside={<span className="text-[11px] text-muted-foreground">bar height = people signed up</span>}>
    {loading && !trend ? <div className="p-4"><Skeleton className="h-56 w-full" /></div>
      : error && !trend ? <SectionError text="Couldn't load the trend." retry={retry} />
      : empty || !trend ? <p className="px-4 py-16 text-center text-sm text-muted-foreground">No sign-ups in this period.</p>
      : <ChartContainer config={TREND_CONFIG} className="aspect-auto h-64 w-full px-2 pt-3">
        <ComposedChart data={trend.points} margin={{ left: 0, right: 8, top: 4 }} accessibilityLayer>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="key" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} tickFormatter={k => tick(String(k), unit)} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36} />
          <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, items) => { const k = String(items?.[0]?.payload?.key ?? ""); return unit === "week" ? `Week of ${tick(k, unit)}` : tick(k, unit); }} />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="live" stackId="s" fill="var(--color-live)" isAnimationActive={!reduce} />
          <Bar dataKey="draft" stackId="s" fill="var(--color-draft)" isAnimationActive={!reduce} />
          <Bar dataKey="other" stackId="s" fill="var(--color-other)" fillOpacity={0.35} radius={[3, 3, 0, 0]} isAnimationActive={!reduce} />
          <Line dataKey="msmes" type="monotone" stroke="var(--color-msmes)" strokeWidth={2} dot={false} isAnimationActive={!reduce} />
        </ComposedChart>
      </ChartContainer>}
  </SectionCard>;
}

type Pick = { id: string; name: string };
/** Section 2b: facts that call for a follow-up. Each row opens itself in the breakdown. */
export function AttentionCard({ quiet, quietQrs, top, days, loading, onPick }: { quiet: (Pick & { before: number })[]; quietQrs: (Pick & { before: number })[]; top: (Pick & { live: number })[]; days: number | null; loading: boolean; onPick: (id: string, kind: "coord" | "qr") => void }) {
  const row = (p: Pick, note: string, kind: "coord" | "qr") => <li key={p.id}>
    <button type="button" onClick={() => onPick(p.id, kind)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted/50 md:min-h-0">
      <span className="min-w-0 truncate" title={p.name}>{p.name}</span><span className="shrink-0 text-xs text-muted-foreground tabular-nums">{note}</span>
    </button>
  </li>;
  const block = (title: string, items: ReactNode[], none: string) => <div className="space-y-1">
    <h3 className="px-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
    {items.length ? <ul>{items}</ul> : <p className="px-2 text-xs text-muted-foreground">{none}</p>}
  </div>;
  const window = days === 1 ? "the day before" : days ? `the ${days} days before` : null;
  return <SectionCard title="Needs attention">
    {loading ? <div className="space-y-2 p-4"><Skeleton className="h-5 w-full" /><Skeleton className="h-5 w-4/5" /><Skeleton className="h-5 w-3/5" /></div>
      : <div className="space-y-4 p-2 py-3">
        {window ? <>
          {block("Coordinators who brought no one", quiet.slice(0, 5).map(q => row(q, `${fmt(q.before)} in ${window}`, "coord")), `Every coordinator active in ${window} brought someone this period.`)}
          {block("QR codes with no sign-ups", quietQrs.slice(0, 5).map(q => row(q, `${fmt(q.before)} in ${window}`, "qr")), `Every QR code used in ${window} brought someone this period.`)}
        </> : <p className="px-2 text-xs text-muted-foreground">Pick a period shorter than a year to compare with the window before.</p>}
        {block("Most live Blue Dots", top.slice(0, 5).map(t => row(t, `${fmt(t.live)} live`, "coord")), "No live Blue Dots in this period.")}
      </div>}
  </SectionCard>;
}

/** Top roles: what employers need against what job seekers want, in the period or open today. */
export function TopJobsCard({ data, loading, error, retry, periodLabel, note }: { data?: { period: RoleRow[]; open: RoleRow[] }; loading: boolean; error: boolean; retry: () => void; periodLabel: string; note?: string }) {
  const [when, setWhen] = useState<"period" | "open">("period");
  const rows = data?.[when] ?? [];
  const list = (key: "vacancies" | "seekers", head: string, unit: string) => {
    const top = rows.filter(r => r[key] > 0).sort((a, b) => b[key] - a[key] || a.role.localeCompare(b.role)).slice(0, 5);
    const max = top[0]?.[key] ?? 0;
    return <div className="min-w-0">
      <h3 className="mb-2 text-xs font-semibold text-muted-foreground">{head}</h3>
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
    {error && !data ? <SectionError text="Couldn't load top jobs." retry={retry} /> : loading && !data ? <div className="grid gap-4 p-4 sm:grid-cols-2"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
      : <div className="grid gap-6 p-4 sm:grid-cols-2">{list("vacancies", "Employers need", "openings")}{list("seekers", "Job seekers want", "people")}</div>}
    <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">Similar role names are merged; open a role to see the names it covers. A post naming several roles shares its openings between them.{note ? ` ${note}` : ""}</p>
  </SectionCard>;
}

/** Ghaziabad by zone: open posts and live profiles today, placed by the dot's own location. */
export function ZonesCard({ zones }: { zones: ZoneRow[] }) {
  const sum = zones.reduce((t, z) => ({ p: t.p + z.liveProfiles, j: t.j + z.livePosts, o: t.o + z.openings }), { p: 0, j: 0, o: 0 });
  return <SectionCard title="Ghaziabad by zone" aside={<span className="text-[11px] text-muted-foreground">open today</span>}>
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th scope="col" className="px-4 py-2 text-left font-medium">Zone</th><th scope="col" className="px-3 py-2 text-right font-medium">Live profiles</th><th scope="col" className="px-3 py-2 text-right font-medium">Live job posts</th><th scope="col" className="px-4 py-2 text-right font-medium">Openings</th></tr></thead>
      <tbody>{zones.map(z => <tr key={z.zone} className="border-t"><td className="px-4 py-1.5">{z.zone}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(z.liveProfiles)}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(z.livePosts)}</td><td className="px-4 py-1.5 text-right tabular-nums">{fmt(z.openings)}</td></tr>)}</tbody>
      <tfoot className="border-t font-semibold"><tr><td className="px-4 py-1.5">Total</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum.p)}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum.j)}</td><td className="px-4 py-1.5 text-right tabular-nums">{fmt(sum.o)}</td></tr></tfoot>
    </table></div>
    <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">Placed by the profile's or post's own map point. "Zone not known" holds dots still on the default location; "Nearby districts" are outside the city zones.</p>
  </SectionCard>;
}

/** Section 5: what each figure means and the known limits of the data. */
export function AboutNumbers() {
  const [open, setOpen] = useState(false);
  const defs: [string, string][] = [
    ["Signed up", DEFINE.signedUp], ["Started a profile", DEFINE.started], ["Live / Live Blue Dots", DEFINE.live], ["Drafts", DEFINE.drafts], ["Applied", DEFINE.applied], ["Live %", DEFINE.livePct],
    ["MSMEs joined", DEFINE.joined], ["With a live job", DEFINE.withLiveJob], ["Live jobs posted", DEFINE.periodLive], ["Open positions", DEFINE.periodOpenings], ["With a real location", DEFINE.periodLocated], ["Profile completeness", DEFINE.fields],
    ["Usable profile", DEFINE.usable], ["Open today", DEFINE.openToday], ["Minimum schema", DEFINE.minSchema], ["Big employers", DEFINE.bigEmployers], ["Feb 2026 JobStack load", DEFINE.jobstack],
  ];
  return <section className="rounded-xl border bg-card">
    <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm font-semibold">
      About these numbers<ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} />
    </button>
    {open && <div className="grid gap-6 border-t px-4 py-4 text-xs leading-relaxed md:grid-cols-2">
      <dl className="space-y-2">{defs.map(([k, v]) => <div key={k}><dt className="font-semibold">{k}</dt><dd className="text-muted-foreground">{v}</dd></div>)}</dl>
      <div className="space-y-2 text-muted-foreground">
        <p className="font-semibold text-foreground">Known limits</p>
        <ul className="list-disc space-y-1.5 pl-4">
          <li>Most older accounts were migrated from the earlier app or bulk-uploaded, so their sign-up date is the upload date.</li>
          <li>About half of profiles have no real location yet, so area-based numbers undercount.</li>
          <li>Profile completeness counts profiles, not people.</li>
          <li>Applications show interest only. Most have no outcome recorded, so this page does not count hires.</li>
          <li>Dates and periods are in IST. The comparison uses the window of the same length just before the period.</li>
          <li>"Read" is when the dashboard last read the tables (shared for 2 minutes), not when the source was last updated.</li>
          <li>Click any underlined number to see the records behind it. Job seeker names and mobiles are never shown.</li>
        </ul>
      </div>
    </div>}
  </section>;
}
