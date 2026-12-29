// Sections of My Blue Dots above the breakdown table: headline, trend, needs attention, and the notes on what each number means.
import { useEffect, useState, type ReactNode } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";
import { ChevronDown, Info } from "lucide-react";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { ArmCounts, Trend } from "@/lib/district-extras.model";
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
} as const;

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

type Figure = { label: string; help: string; value?: number; prev?: number; tone?: string };
function FigureTile({ f, days, failed }: { f: Figure; days: number | null; failed: boolean }) {
  return <div className="min-w-0 px-4 py-3">
    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">{f.label}<Tip text={f.help} /></div>
    <div className={cn("mt-1 text-3xl font-bold tabular-nums", f.tone)}>{f.value === undefined ? (failed ? "—" : <Skeleton className="h-8 w-20" />) : fmt(f.value)}</div>
    <div className="mt-1 min-h-4 text-[11px] text-muted-foreground tabular-nums">{f.value !== undefined && f.prev !== undefined && days ? deltaText(f.value, f.prev, days) : null}</div>
  </div>;
}

/** Section 1: what we have, how much of it is live, and the change against the window before. */
export function Headline({ total, prev, days, unlinked, failed }: { total?: ArmCounts; prev?: ArmCounts; days: number | null; unlinked?: ArmCounts; failed: boolean }) {
  const s = total?.seekers, e = total?.employers, p = total?.posts;
  const ps = prev?.seekers, pe = prev?.employers, pp = prev?.posts;
  const seekers: Figure[] = [
    { label: "Live Blue Dots", help: DEFINE.live, value: s?.live, prev: ps?.live, tone: "text-emerald-600 dark:text-emerald-400" },
    { label: "Drafts", help: DEFINE.drafts, value: s && s.started - s.live, prev: ps && ps.started - ps.live },
    { label: "Applied", help: DEFINE.applied, value: s?.applied, prev: ps?.applied },
  ];
  const msmes: Figure[] = [
    { label: "MSMEs joined", help: DEFINE.joined, value: e?.joined, prev: pe?.joined },
    { label: "Live jobs posted", help: DEFINE.periodLive, value: p?.periodLive, prev: pp?.periodLive, tone: "text-blue-600 dark:text-blue-400" },
    { label: "Open positions", help: DEFINE.periodOpenings, value: p?.periodOpenings, prev: pp?.periodOpenings },
  ];
  const group = (title: string, sub: string, figs: Figure[]) => <div className="rounded-xl border bg-card">
    <div className="flex items-baseline justify-between gap-2 border-b px-4 py-2"><h2 className="text-sm font-semibold">{title}</h2><span className="text-[11px] text-muted-foreground">{sub}</span></div>
    <div className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">{figs.map(f => <FigureTile key={f.label} f={f} days={days} failed={failed} />)}</div>
  </div>;
  const u = unlinked && (unlinked.seekers.signedUp || unlinked.employers.joined) ? unlinked : null;
  return <div className="space-y-2">
    <div className="grid gap-4 lg:grid-cols-2">
      {group("Seekers", s ? `of ${fmt(s.signedUp)} who signed up` : "who signed up in the period", seekers)}
      {group("MSMEs and jobs", "in the period", msmes)}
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
          {block("Coordinators who brought no one", quiet.map(q => row(q, `${fmt(q.before)} in ${window}`, "coord")), `Every coordinator active in ${window} brought someone this period.`)}
          {block("QR codes with no sign-ups", quietQrs.map(q => row(q, `${fmt(q.before)} in ${window}`, "qr")), `Every QR code used in ${window} brought someone this period.`)}
        </> : <p className="px-2 text-xs text-muted-foreground">Pick a period shorter than a year to compare with the window before.</p>}
        {block("Most live Blue Dots", top.map(t => row(t, `${fmt(t.live)} live`, "coord")), "No live Blue Dots in this period.")}
      </div>}
  </SectionCard>;
}

/** Section 5: what each figure means and the known limits of the data. */
export function AboutNumbers() {
  const [open, setOpen] = useState(false);
  const defs: [string, string][] = [
    ["Signed up", DEFINE.signedUp], ["Started a profile", DEFINE.started], ["Live / Live Blue Dots", DEFINE.live], ["Drafts", DEFINE.drafts], ["Applied", DEFINE.applied], ["Live %", DEFINE.livePct],
    ["MSMEs joined", DEFINE.joined], ["With a live job", DEFINE.withLiveJob], ["Live jobs posted", DEFINE.periodLive], ["Open positions", DEFINE.periodOpenings], ["With a real location", DEFINE.periodLocated], ["Profile completeness", DEFINE.fields],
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
        </ul>
      </div>
    </div>}
  </section>;
}
