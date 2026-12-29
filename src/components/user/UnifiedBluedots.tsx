import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, ChevronDown, ChevronRight, Copy, LoaderCircle, MapPin, RefreshCw, X, Download, Search, FileDown } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuCheckboxItem } from "@/components/ui/dropdown-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useLiveRollup } from "./live-rollup";
import { fetchScopedSeekers, fetchCoordinatorQrs, fetchProviderFieldCompletion, fetchScopedProviders, type ScopedSeekerRow, type FieldCompletion, type QrRow, type ProviderFieldCompletion, type ProviderRow, type ScopedProviders } from "@/lib/scoped-seekers.functions";
import { fetchDistrictExtras, type Metric } from "@/lib/district-extras.functions";
import { upDistrictOf, UP_DISTRICT_NAMES, NO_QR, UNATTRIBUTED, sumArms, type ArmCounts, type ArmSeekers, type QrFields } from "@/lib/district-extras.model";
import { istDateKey, v2TimeRange } from "@/lib/bluedots-v2.model";
import { AboutNumbers, AttentionCard, DEFINE, Headline, NumButton, SectionCard, SectionError, Tip, TopJobsCard, TrendCard, ZonesCard, type OpenNumber } from "./BluedotsSections";
import { NumberDrawer, type DrawerSpec } from "./BluedotsDrawer";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { previousWindow, toCsv, topLive, wentQuiet } from "./bluedots-metrics";
import { instanceOf } from "@/lib/district-instance";
import { fmtDay, fmtWindow } from "@/lib/district-dashboard.model";
import { districtTree } from "./district-tree";

type Status = ScopedSeekerRow["status"];
const SIGNAL: Record<ScopedSeekerRow["profileSignal"], string> = {
  Strong: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  Moderate: "border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  Weak: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
};
const fmt = (n: number) => n.toLocaleString("en-IN");
type Level = "district" | "org" | "coord" | "qr";
type Agg = { id: string; name: string; ids: string[]; c?: ArmCounts };
type View = "seeker" | "provider";
function Seg<T extends string>({ value, options, onChange, size = "sm", label }: { value: T; options: [T, string][]; onChange: (v: T) => void; size?: "sm" | "lg"; label: string }) {
  return <div className="inline-flex rounded-lg border bg-muted/40 p-0.5" role="group" aria-label={label}>{options.map(([v, t]) => <Button key={v} variant="ghost" aria-pressed={value === v} onClick={() => onChange(v)} className={cn("h-auto rounded-md font-medium text-muted-foreground hover:bg-transparent", size === "lg" ? "px-4 py-1.5 text-sm font-semibold" : "px-2.5 py-1 text-xs", value === v && "bg-background text-foreground shadow-sm hover:bg-background")}>{t}</Button>)}</div>;
}
/** True once the counts read has failed: missing numbers then show "—" instead of loading forever. */
const FailedCtx = createContext(false);
/** "Show more details": quality % columns in the table, remembered in this browser. */
const MoreCtx = createContext(false);
function Num({ v, onOpen }: { v: Val; onOpen?: OpenNumber }) {
  const failed = useContext(FailedCtx);
  return <td className={cn(td, v.n ? v.tone : "text-muted-foreground")}>{v.n && v.metric && onOpen ? <NumButton n={v.n} metric={v.metric} title={v.label} onOpen={onOpen} /> : valText(v, failed)}</td>;
}
type Val = { label: string; n?: number; tone?: string; help: string; pct?: boolean; metric?: Metric; dash?: boolean };
const valText = (v: Val, failed: boolean) => v.dash ? "–" : v.n === undefined ? (failed ? "—" : "…") : v.pct ? `${v.n}%` : fmt(v.n);
/** A quality share: red under 50%, "–" when there is nothing to divide by. */
const share = (label: string, help: string, n?: number, base?: number): Val => base === undefined || n === undefined ? { label, help, pct: true } : !base ? { label, help, dash: true } : { label, help, pct: true, n: Math.round(n / base * 100), tone: n / base < 0.5 ? "text-red-600 dark:text-red-400" : undefined };
/** Whether a flat row (QR or unlinked) has anything to show in this view and period. */
const hasCounts = (c: ArmCounts | undefined, view: View, windowed: boolean) => !!c && (view === "provider" ? (windowed ? c.employers.joined + c.posts.periodLive > 0 : c.employers.joined + c.posts.live + c.posts.draft > 0) : (windowed ? c.seekers.signedUp > 0 : c.seekers.signedUp + c.seekers.live > 0));
// Column names and meanings match the headline exactly (DEFINE), so a row can be read against the cards.
function providerVals(c?: ArmCounts, more = false): Val[] {
  const e = c?.employers, p = c?.posts;
  const of = "of live jobs posted in the period.";
  return [
    { label: "MSMEs joined", n: e?.joined, help: DEFINE.joined, metric: "msmes" },
    { label: "With a live job", n: e?.withLiveJob, help: DEFINE.withLiveJob, metric: "withLive" },
    { label: "Live jobs posted", n: p?.periodLive, tone: "text-blue-600 dark:text-blue-400", help: DEFINE.periodLive, metric: "posts" },
    { label: "Open positions", n: p?.periodOpenings, help: DEFINE.periodOpenings },
    ...(more ? [
      share("Has full location", `Share ${of} with a real location`, p?.periodLocated, p?.periodLive),
      share("Has job role", `Share ${of} with a job role`, p?.periodRole, p?.periodLive),
      share("Has no. of vacancies", `Share ${of} saying how many people`, p?.periodPositions, p?.periodLive),
      share("Has pay", `Share ${of} with pay`, p?.periodPay, p?.periodLive),
      share("Has minimum schema", `Share ${of} ${DEFINE.minSchema}`, p?.periodMin, p?.periodLive),
    ] : []),
  ];
}
function seekerVals(c?: ArmCounts, more = false): Val[] {
  const s = c?.seekers, f = s?.fields;
  const of = "of live profiles of the people who signed up.";
  return [
    { label: "Signed up", n: s?.signedUp, help: DEFINE.signedUp, metric: "seekers" },
    { label: "Live", n: s?.live, tone: "text-emerald-600 dark:text-emerald-400", help: DEFINE.live, metric: "live" },
    { label: "Drafts", n: s && s.started - s.live, help: DEFINE.drafts, metric: "drafts" },
    { label: "Applied", n: s?.applied, help: DEFINE.applied, metric: "applied" },
    { label: "Live %", n: s && (s.signedUp ? Math.round(s.live / s.signedUp * 100) : 0), pct: true, help: DEFINE.livePct },
    ...(more ? [
      share("Has location", `Share ${of} with a real location`, f?.location, f?.total),
      share("Has role wanted", `Share ${of} with a job role`, f?.role, f?.total),
      share("Has education", `Share ${of} with education`, f?.education, f?.total),
      share("Has experience", `Share ${of} with experience`, f?.experience, f?.total),
      share("Usable", `Share of live people with a usable profile. ${DEFINE.usable}`, s?.usable, s?.live),
    ] : []),
  ];
}
function ProviderCells({ c, onOpen }: { c?: ArmCounts; onOpen?: OpenNumber }) {
  const more = useContext(MoreCtx);
  return <>{providerVals(c, more).map(v => <Num key={v.label} v={v} onOpen={onOpen} />)}</>;
}
function ProviderRows({ instance, coordId, from, to, loc }: { instance: string; coordId: string; from: string | null; to: string | null; loc?: { total: number; located: number } }) {
  const fn = useServerFn(fetchScopedProviders);
  const cols = useCols();
  const q = useQuery({ queryKey: ["scoped-providers", instance, coordId, from ?? "", to ?? ""], queryFn: () => fn({ data: { instance, coordinatorId: coordId, from, to } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
  const pfFn = useServerFn(fetchProviderFieldCompletion);
  const pfq = useQuery({ queryKey: ["provider-fields", instance, coordId, from ?? "", to ?? ""], queryFn: () => pfFn({ data: { instance, coordinatorId: coordId, from, to } }), staleTime: 5 * 60_000 });
  const qrFn = useServerFn(fetchCoordinatorQrs);
  const qrq = useQuery({ queryKey: ["coord-qrs", instance, coordId], queryFn: () => qrFn({ data: { instance, coordinatorId: coordId } }), staleTime: 5 * 60_000 });
  if (q.isPending) return <tr className="border-t bg-muted/20"><td colSpan={cols.provider} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading MSMEs…</td></tr>;
  if (q.isError) return <tr className="border-t bg-muted/20"><td colSpan={cols.provider} className="px-3 py-3 text-xs text-muted-foreground">Couldn't load MSMEs. <Button variant="link" size="sm" onClick={() => void q.refetch()}>Retry</Button></td></tr>;
  const rows = q.data.rows;
  const hasPf = !!pfq.data && pfq.data.total > 0;
  const qrReady = !!qrq.data;
  return <tr className="border-t"><td colSpan={cols.provider} className="p-0">
    {pfq.isError && <div className="border-t px-3 py-2 text-xs text-muted-foreground">Couldn't load provider field completion. <Button variant="link" size="sm" onClick={() => void pfq.refetch()}>Retry</Button></div>}
    {qrq.isError && <div className="border-t px-3 py-2 text-xs text-muted-foreground">Couldn't load coordinator QR codes. <Button variant="link" size="sm" onClick={() => void qrq.refetch()}>Retry</Button></div>}
    {(hasPf || qrReady) && <div className="grid border-t divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
      {hasPf && <ProviderFieldPanel pf={pfq.data!} loc={loc} full={!qrReady} />}
      {qrReady && <QrPanel qrs={qrq.data!} full={!hasPf} />}
    </div>}
    <ProviderTable rows={rows}>
      {!rows.length && <tr className="border-t"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground">No MSMEs found.</td></tr>}
      {q.data.capped && <tr className="border-t"><td colSpan={7} className="px-3 py-2 text-xs text-muted-foreground">Showing first 1,000 MSMEs.</td></tr>}
    </ProviderTable>
  </td></tr>;
}
type Filters = { time: "all" | "custom" | "this_year" | "last_15_days" | "today" | "yesterday" | "this_week" | "last_week" | "this_month" | "last_month"; signal: "all" | ScopedSeekerRow["profileSignal"]; status: "all" | Status };

function FilterMenu<T extends string>({ label, value, options, onValueChange, active = value !== "all", size = "sm" }: { label: string; value: T; options: [T, string][]; onValueChange: (v: T) => void; active?: boolean; size?: "sm" | "lg" }) {
  const selected = options.find(([v]) => v === value)?.[1] ?? value;
  const lg = size === "lg";
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="outline" aria-label={`${label}: ${selected}`} className={cn("inline-flex h-auto items-center gap-1.5 rounded-lg border bg-muted/40 shadow-none", lg ? "gap-2 border-primary/40 bg-primary/10 px-3.5 py-2 text-base font-extrabold text-foreground" : "px-2.5 py-1.5 text-[13px]", !lg && active && "border-primary/30 bg-primary/10 text-foreground")}>
        {lg ? <CalendarDays className="h-4 w-4 text-primary" /> : <span className={cn("text-xs text-muted-foreground", active && "text-primary/80")}>{label}</span>}
        <span>{selected}</span><ChevronDown className={cn("opacity-60", lg ? "h-4 w-4" : "h-3 w-3")} />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
      <DropdownMenuRadioGroup value={value} onValueChange={v => { const option = options.find(([key]) => key === v); if (option) onValueChange(option[0]); }}>
        {options.map(([v, text]) => <DropdownMenuRadioItem key={v} value={v}>{text}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}
const td = "px-3 py-2.5 text-right tabular-nums";
/** Columns in the main table per view (Name + number columns), for the drill-down rows. */
const COLS = { seeker: 6, provider: 5 } as const;
const COLS_MORE = { seeker: 11, provider: 10 } as const;
const useCols = () => useContext(MoreCtx) ? COLS_MORE : COLS;
function AggCells({ c, onOpen }: { c?: ArmCounts; onOpen?: OpenNumber }) {
  const more = useContext(MoreCtx);
  return <>{seekerVals(c, more).map(v => <Num key={v.label} v={v} onOpen={onOpen} />)}</>;
}
/** Phone layout: one card per organisation or coordinator, numbers in two columns. */
function MobileCard({ a, depth, open, onToggle, view, expandable = true, onOnly, onOpen, children }: { a: Agg; depth: number; open: boolean; onToggle: () => void; view: View; expandable?: boolean; onOnly?: () => void; onOpen?: OpenNumber; children?: ReactNode }) {
  const Icon = open ? ChevronDown : ChevronRight;
  const more = useContext(MoreCtx);
  const vals = view === "provider" ? providerVals(a.c, more) : seekerVals(a.c, more);
  const failed = useContext(FailedCtx);
  return <div className={cn("overflow-hidden rounded-xl border bg-card", depth === 1 && "ml-4", depth > 1 && "ml-8")}>
    <div className="flex items-center">
      {expandable ? <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-11 flex-1 items-center gap-2 px-3 py-2.5 text-left text-sm font-semibold"><Icon className="h-4 w-4 shrink-0 text-muted-foreground" />{a.name}</button> : <p className="flex-1 px-3 py-2.5 text-sm font-semibold">{a.name}</p>}
      {onOnly && <Button variant="ghost" size="sm" onClick={onOnly} aria-label={`Show only ${a.name}`} className="mr-1 min-h-11 shrink-0 text-xs font-normal text-primary">Show only</Button>}
    </div>
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t px-3 py-2.5 text-xs">
      {vals.map(v => <div key={v.label} className="flex items-baseline justify-between gap-2"><dt className="text-muted-foreground">{v.label}</dt><dd className={cn("font-semibold tabular-nums", v.n ? v.tone : "text-muted-foreground")}>{v.n && v.metric && onOpen ? <NumButton n={v.n} metric={v.metric} title={v.label} onOpen={onOpen} className="min-h-11 md:min-h-0" /> : valText(v, failed)}</dd></div>)}
    </dl>
    {children}
  </div>;
}
function SeekerRow({ r }: { r: ScopedSeekerRow }) {
  return <tr className="border-t hover:bg-muted/30">
    <td className="px-3 py-2.5"><span className="font-mono text-xs break-all text-muted-foreground">{r.id}</span></td>
    <td className="px-3 py-2.5 whitespace-nowrap text-xs text-muted-foreground">{qrDate(r.joined)}</td>
    <td className="px-3 py-2.5"><span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", SIGNAL[r.profileSignal])}>{r.profileSignal}</span></td>
    <td className={td}>{r.applied}</td><td className={td}>{r.accepted}</td><td className={td}>{r.rejected}</td><td className={td}>{r.pending}</td><td className={td}>{r.servicesAccepted}</td>
    <td className={cn(td, r.source === "—" && "text-muted-foreground")}>{r.source}</td>
    <td className="px-3 py-2.5 whitespace-nowrap text-xs text-muted-foreground tabular-nums">{r.profileCompletion}% complete</td>
  </tr>;
}
function SeekerTable({ rows, children }: { rows: ScopedSeekerRow[]; children?: ReactNode }) {
  const subtotal = rows.reduce((s, r) => ({ accepted: s.accepted + r.accepted, rejected: s.rejected + r.rejected, pending: s.pending + r.pending, services: s.services + r.servicesAccepted }), { accepted: 0, rejected: 0, pending: 0, services: 0 });
  return <div className="bg-muted/20">
    <p className="px-3 py-3 text-xs text-muted-foreground">{fmt(rows.length)} seekers · {fmt(subtotal.accepted)} accepted · {fmt(subtotal.rejected)} rejected · {fmt(subtotal.pending)} pending · {fmt(subtotal.services)} services</p>
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label="Seeker application outcomes">
        <thead className="border-t bg-muted/50 text-xs text-muted-foreground"><tr>
          {["Seeker", "Joined", "Signal", "Applied", "Accepted", "Rejected", "Pending", "Services", "Source", "Profile"].map((h, i) => <th key={h} scope="col" className={cn("px-3 py-2 font-medium whitespace-nowrap", i >= 3 && i <= 8 ? "text-right" : "text-left")}>{h}</th>)}
        </tr></thead>
        <tbody>{rows.map(r => <SeekerRow key={r.id} r={r} />)}{children}</tbody>
      </table>
    </div>
  </div>;
}
/** V1 periods use IST calendar boundaries; current periods remain open-ended. */
function timeRange(key: Exclude<Filters["time"], "custom">, now: number): { from: string | null; to: string | null } {
  // This year = 1 January (IST) to now.
  if (key === "this_year") return { from: new Date(Date.parse(`${istDateKey(now).slice(0, 4)}-01-01T00:00:00+05:30`)).toISOString(), to: null };
  // Last 15 days = today plus the 14 IST days before it, the same window the district counts and V2 use.
  const range = v2TimeRange(key, now);
  return key === "today" || key === "last_15_days" || key === "this_week" || key === "this_month" ? { ...range, to: null } : range;
}
/** Custom period: whole IST days from `from` to `to`, both included; dates typed the wrong way round are swapped. */
export function customRange(from: string, to: string): { from: string | null; to: string | null } {
  if (from && to && from > to) [from, to] = [to, from];
  const start = from ? Date.parse(`${from}T00:00:00+05:30`) : NaN, end = to ? Date.parse(`${to}T00:00:00+05:30`) + 86_400_000 : NaN;
  return { from: Number.isFinite(start) ? new Date(start).toISOString() : null, to: Number.isFinite(end) ? new Date(end).toISOString() : null };
}
/** "1 Dec to 5 Dec 2026" for a custom period, en-IN style. */
export function customLabel(from: string, to: string): string {
  if (from && to && from > to) [from, to] = [to, from];
  return from && to ? fmtWindow({ from, to }) : from ? `from ${fmtDay(from)}` : to ? `until ${fmtDay(to)}` : "All time";
}
const PERIODS: [Filters["time"], string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["this_week", "This week"], ["last_week", "Last week"], ["last_15_days", "Last 15 days"], ["this_month", "This month"], ["last_month", "Last month"], ["this_year", "This year"], ["all", "All time"], ["custom", "Custom dates"]];
/** "all", a UP district name, or "other" (no known UP district). */
type Area = string;
const OTHER_UP = "other";
// A coordinator's district: from its QR links and QR locations (server: coordDistricts), else its own or its organisation's name.
const districtOfCoord = (c: { id: string; name: string }, orgName: string, known: Record<string, string>) => known[c.id] ?? upDistrictOf(c.name) ?? upDistrictOf(orgName) ?? OTHER_UP;
function useCurrentIstDate() {
  const [date, setDate] = useState(() => istDateKey(Date.now()));
  useEffect(() => {
    const update = () => setDate(istDateKey(Date.now()));
    const timer = window.setInterval(update, 60_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  return date;
}
function passes(r: ScopedSeekerRow, f: Filters) {
  if (f.signal !== "all" && r.profileSignal !== f.signal) return false;
  if (f.status !== "all" && r.status !== f.status) return false;
  return true;
}
const FIELDS: { key: "role" | "location" | "experience" | "age" | "education"; label: string }[] = [
  { key: "role", label: "Job role" }, { key: "location", label: "Location" },
  { key: "experience", label: "Experience" }, { key: "age", label: "Age" }, { key: "education", label: "Education" },
];
function FieldBars({ caption, items, full }: { caption: string; items: { label: string; pct: number }[]; full?: boolean }) {
  const sorted = [...items].sort((a, b) => a.pct - b.pct);
  const bar = (p: number) => p < 40 ? "bg-rose-500" : p < 75 ? "bg-amber-500" : "bg-emerald-500";
  const txt = (p: number) => p < 40 ? "text-rose-600 dark:text-rose-400" : p < 75 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400";
  return <div className={cn("px-4 py-3", full && "md:col-span-2")}>
    <div className="mb-2 flex items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Field completion</span><span className="text-[11px] text-muted-foreground/70">{caption}</span></div>
    <div className="space-y-1.5">
      {sorted.map(f => <div key={f.label} className="flex items-center gap-2.5">
        <span className="w-16 shrink-0 text-[11px] text-muted-foreground">{f.label}</span>
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full rounded-full", bar(f.pct))} style={{ width: `${f.pct}%` }} /></span>
        <span className={cn("w-7 shrink-0 text-right text-[11px] font-semibold tabular-nums", txt(f.pct))}>{f.pct}%</span>
      </div>)}
    </div>
  </div>;
}
function FieldCompletionPanel({ fc, full }: { fc: FieldCompletion; full?: boolean }) {
  const items = FIELDS.map(f => ({ label: f.label, pct: fc.total ? Math.round((fc[f.key] as number) / fc.total * 100) : 0 }));
  return <FieldBars caption={`% of ${fmt(fc.total)} live profiles`} items={items} full={full} />;
}
const PFIELDS: { key: "role" | "pay" | "positions" | "experience" | "education"; label: string }[] = [
  { key: "role", label: "Job role" }, { key: "pay", label: "Pay" }, { key: "positions", label: "Positions" },
  { key: "experience", label: "Experience" }, { key: "education", label: "Education" },
];
function ProviderFieldPanel({ pf, loc, full }: { pf: ProviderFieldCompletion; loc?: { total: number; located: number }; full?: boolean }) {
  const items = PFIELDS.map(f => ({ label: f.label, pct: pf.total ? Math.round((pf[f.key] as number) / pf.total * 100) : 0 }));
  if (loc?.total) items.push({ label: "Location", pct: Math.round(loc.located / loc.total * 100) });
  return <FieldBars caption={`% of ${fmt(pf.total)} postings`} items={items} full={full} />;
}
function ProviderRow({ r }: { r: ProviderRow }) {
  return <tr className="border-t hover:bg-muted/30">
    <td className="px-3 py-2.5"><span className="font-mono text-xs break-all text-muted-foreground">{r.id}</span></td>
    <td className="px-3 py-2.5"><span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", SIGNAL[r.signal])}>{r.signal}</span></td>
    <td className={td}>{fmt(r.postings)}</td>
    <td className={cn(td, r.live ? "text-violet-600 dark:text-violet-400" : "text-muted-foreground")}>{fmt(r.live)}</td>
    <td className={cn(td, r.applications ? "" : "text-muted-foreground")}>{fmt(r.applications)}</td>
    <td className={cn("px-3 py-2.5", r.source === "—" && "text-muted-foreground")}>{r.source}</td>
    <td className="px-3 py-2.5 whitespace-nowrap text-xs text-muted-foreground tabular-nums">{r.completeness}% complete</td>
  </tr>;
}
function ProviderTable({ rows, children }: { rows: ProviderRow[]; children?: ReactNode }) {
  const subtotal = rows.reduce((s, r) => ({ postings: s.postings + r.postings, live: s.live + r.live, apps: s.apps + r.applications }), { postings: 0, live: 0, apps: 0 });
  return <div className="bg-muted/20">
    <p className="px-3 py-3 text-xs text-muted-foreground">{fmt(rows.length)} MSMEs · {fmt(subtotal.postings)} postings · {fmt(subtotal.live)} live · {fmt(subtotal.apps)} applications</p>
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label="MSME postings">
        <thead className="border-t bg-muted/50 text-xs text-muted-foreground"><tr>
          {["MSME", "Signal", "Postings", "Live", "Applications", "Source", "Completeness"].map((h, i) => <th key={h} scope="col" className={cn("px-3 py-2 font-medium whitespace-nowrap", i >= 2 && i <= 4 ? "text-right" : "text-left")}>{h}</th>)}
        </tr></thead>
        <tbody>{rows.map(r => <ProviderRow key={r.id} r={r} />)}{children}</tbody>
      </table>
    </div>
  </div>;
}
async function downloadQr(url: string, title: string) {
  try {
    const dataUrl = await QRCode.toDataURL(url, { width: 640, margin: 2, errorCorrectionLevel: "M" });
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "qr"}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  } catch { /* ignore */ }
}
function qrDate(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}
function FunnelStage({ n, label, sub, tone }: { n: number; label: string; sub: string; tone?: string }) {
  return <div className="flex-1 rounded-xl border bg-muted/20 px-3 py-2.5">
    <div className={cn("text-xl font-bold leading-none tabular-nums", tone)}>{fmt(n)}</div>
    <div className="mt-1 text-[11px] text-muted-foreground">{label}</div>
    <div className="text-[10px] text-muted-foreground/70">{sub}</div>
  </div>;
}
function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(null), 2000); return () => clearTimeout(t); }, [copied]);
  return <Button variant="outline" size="sm" disabled={!url} className="w-full" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied("yes"), () => setCopied("no"))}>
    <Copy className="mr-2 h-3.5 w-3.5" /><span aria-live="polite">{copied === "yes" ? "Link copied" : copied === "no" ? "Couldn't copy" : "Copy link"}</span>
  </Button>;
}
const QrFieldsCtx = createContext<Record<string, QrFields> | undefined>(undefined);
function QrDetailDialog({ qr, onClose }: { qr: QrRow | null; onClose: () => void }) {
  const qf = useContext(QrFieldsCtx)?.[qr?.linkId ?? ""];
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setImg(null); // never show the previous QR while the new one renders
    if (qr?.url) QRCode.toDataURL(qr.url, { width: 320, margin: 2, errorCorrectionLevel: "M" }).then(d => { if (alive) setImg(d); }).catch(() => {});
    return () => { alive = false; };
  }, [qr?.url]);
  const pct = (n: number) => qr && qr.brought ? Math.round(n / qr.brought * 100) : 0;
  return <Dialog open={!!qr} onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="max-w-2xl">
      {qr && <>
        <DialogHeader>
          <DialogTitle className="pr-6 text-base leading-snug">{qr.title}</DialogTitle>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{[qr.location, qr.eventDate ? `Event ${qrDate(qr.eventDate)}` : null].filter(Boolean).join(" · ") || "—"}</span>
            <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase", qr.status === "live" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400")}>{qr.status}</span>
          </div>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
          <div className="flex flex-col items-center gap-3">
            <div className="rounded-xl bg-white p-3">{img ? <img src={img} alt="QR code" className="h-[150px] w-[150px]" /> : <div className="h-[150px] w-[150px] animate-pulse rounded bg-muted" />}</div>
            <Button variant="outline" size="sm" disabled={!qr.url} className="w-full" onClick={() => downloadQr(qr.url, qr.title)}><Download className="mr-2 h-3.5 w-3.5" />Download PNG</Button>
            <CopyLink url={qr.url} />
            <p className="break-all text-center text-[10px] text-muted-foreground">{qr.url || "—"}</p>
          </div>
          <div className="space-y-3">
            {qr.seekers > 0 && <div className="flex items-stretch gap-2">
              <FunnelStage n={qr.seekers} label="Seekers" sub="via this QR" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qr.liveProfiles} label="Live profile" sub={`${pct(qr.liveProfiles)}% of brought`} tone="text-emerald-600 dark:text-emerald-400" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qr.applied} label="Applied" sub={`${pct(qr.applied)}% of brought`} tone="text-blue-600 dark:text-blue-400" />
            </div>}
            {qr.providers > 0 && <div className="flex items-stretch gap-2">
              <FunnelStage n={qr.providers} label="MSMEs" sub="via this QR" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qf?.postings.total ?? 0} label="Postings" sub="any status" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qf?.postings.live ?? 0} label="Live postings" sub="visible to seekers" tone="text-violet-600 dark:text-violet-400" />
            </div>}
            {qr.seekers > 0 && !!qf?.seekers.total && <div className="rounded-xl border bg-muted/20"><FieldBars caption={`live seeker profiles · ${fmt(qf.seekers.total)}`} items={FIELDS.map(f => ({ label: f.label, pct: Math.round(qf.seekers[f.key] / qf.seekers.total * 100) }))} /></div>}
            {qr.providers > 0 && !!qf?.postings.total && <div className="rounded-xl border bg-muted/20"><FieldBars caption={`MSME postings · ${fmt(qf.postings.total)}`} items={[{ label: "Pay", pct: Math.round(qf.postings.salary / qf.postings.total * 100) }, { label: "Location", pct: Math.round(qf.postings.location / qf.postings.total * 100) }, { label: "Positions", pct: Math.round(qf.postings.positions / qf.postings.total * 100) }]} /></div>}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl border bg-muted/20 px-3 py-2.5 text-[11px] sm:grid-cols-4">
              <div><dt className="text-muted-foreground">Last 7 days</dt><dd className="font-semibold tabular-nums">{fmt(qr.brought7d)}</dd></div>
              <div><dt className="text-muted-foreground">Last 30 days</dt><dd className="font-semibold tabular-nums">{fmt(qr.brought30d)}</dd></div>
              <div><dt className="text-muted-foreground">First sign-up</dt><dd className="font-semibold">{qrDate(qr.firstSignup)}</dd></div>
              <div><dt className="text-muted-foreground">Last sign-up</dt><dd className="font-semibold">{qrDate(qr.lastSignup)}</dd></div>
            </dl>
          </div>
        </div>
      </>}
    </DialogContent>
  </Dialog>;
}
function QrPanel({ qrs, full }: { qrs: QrRow[]; full?: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<QrRow | null>(null);
  const active = qrs.filter(r => r.brought > 0);
  const rest = qrs.filter(r => r.brought === 0);
  const shown: QrRow[] = showAll || active.length === 0 ? qrs : active;
  return <div className={cn("px-4 py-3", full && "md:col-span-2")}>
    <div className="mb-2 flex items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">QR codes</span><span className="text-[11px] text-muted-foreground/70">{qrs.length ? "which brought what · click a row" : "which brought what"}</span></div>
    {qrs.length === 0
      ? <p className="rounded-lg border border-dashed bg-muted/10 px-3 py-4 text-center text-[11px] text-muted-foreground">No QR codes yet. Attribution will appear here once registration links are added for this coordinator.</p>
      : <>
        <ul className="space-y-1">
          {shown.map(r => <li key={r.linkId}>
            <div className="flex items-center gap-2.5 rounded-lg border bg-muted/20 px-2.5 py-1.5">
              <button type="button" onClick={() => setSelected(r)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left transition-colors hover:text-foreground md:min-h-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium">{r.title}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{[r.location, r.eventDate, r.status !== "live" ? r.status : null].filter(Boolean).join(" · ") || "—"}</div>
                </div>
                <div className="shrink-0 text-right leading-tight">
                  <div className="text-xs font-bold tabular-nums">{fmt(r.brought)} total</div>
                  <div className="text-[10px] text-muted-foreground tabular-nums">{fmt(r.brought30d)} in 30 days</div>
                </div>
              </button>
              <Button variant="outline" size="icon" disabled={!r.url} title="Download QR" aria-label={`Download QR for ${r.title}`} className="h-11 w-11 shrink-0 md:h-7 md:w-7" onClick={() => downloadQr(r.url, r.title)}><Download className="h-3.5 w-3.5" /></Button>
            </div>
          </li>)}
        </ul>
        {rest.length > 0 && active.length > 0 && !showAll && <button type="button" onClick={() => setShowAll(true)} className="mt-1.5 min-h-11 text-[11px] text-muted-foreground hover:text-foreground md:min-h-0">Show {rest.length} more</button>}
      </>}
    <QrDetailDialog qr={selected} onClose={() => setSelected(null)} />
  </div>;
}
function SeekerRows({ instance, coordId, filters, from, to, source, fc }: { instance: string; coordId: string; filters: Filters; from: string | null; to: string | null; source: string | null; fc?: FieldCompletion }) {
  const fn = useServerFn(fetchScopedSeekers);
  const cols = useCols();
  const q = useQuery({ queryKey: ["scoped-seekers", instance, coordId, from ?? "", to ?? "", source ?? ""], queryFn: () => fn({ data: { instance, coordinatorId: coordId, from, to, source } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
  const qrFn = useServerFn(fetchCoordinatorQrs);
  const qrq = useQuery({ queryKey: ["coord-qrs", instance, coordId], queryFn: () => qrFn({ data: { instance, coordinatorId: coordId } }), staleTime: 5 * 60_000 });
  if (q.isPending) return <tr className="border-t bg-muted/20"><td colSpan={cols.seeker} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading seekers…</td></tr>;
  if (q.isError) return <tr className="border-t bg-muted/20"><td colSpan={cols.seeker} className="px-3 py-3 text-xs text-muted-foreground">Couldn't load seekers. <Button variant="link" size="sm" onClick={() => void q.refetch()}>Retry</Button></td></tr>;
  const rows = q.data.rows.filter(r => passes(r, filters));
  return <tr className="border-t"><td colSpan={cols.seeker} className="p-0">
    {qrq.isError && <div className="border-t px-3 py-2 text-xs text-muted-foreground">Couldn't load coordinator QR codes. <Button variant="link" size="sm" onClick={() => void qrq.refetch()}>Retry</Button></div>}
    {(() => {
      const hasFc = !!fc && fc.total > 0;
      const qrReady = !!qrq.data;
      if (!hasFc && !qrReady) return null;
      return <div className="grid border-t divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
        {hasFc && <FieldCompletionPanel fc={fc!} full={!qrReady} />}
        {qrReady && <QrPanel qrs={qrq.data!} full={!hasFc} />}
      </div>;
    })()}
    <SeekerTable rows={rows}>
      {!rows.length && <tr className="border-t"><td colSpan={10} className="px-3 py-3 text-xs text-muted-foreground">No seekers match.</td></tr>}
      {q.data.capped && <tr className="border-t"><td colSpan={10} className="px-3 py-2 text-xs text-muted-foreground">Showing first 1,000 profiles.</td></tr>}
    </SeekerTable>
  </td></tr>;
}
function AggRow({ a, depth, open, onToggle, view, expandable = true, onOnly, onOpen }: { a: Agg; depth: number; open: boolean; onToggle: () => void; view: View; expandable?: boolean; onOnly?: () => void; onOpen?: OpenNumber }) {
  const Icon = open ? ChevronDown : ChevronRight;
  return <tr className="border-t hover:bg-muted/30">
    <td className="sticky left-0 z-10 min-w-[12rem] bg-card px-3 py-2.5" style={{ paddingLeft: 12 + depth * 24 }}>
      {!expandable ? <span className="font-semibold">{a.name}</span> : <Button variant="ghost" onClick={onToggle} className="h-auto justify-start gap-1.5 whitespace-normal p-0 text-left font-semibold hover:bg-transparent" aria-expanded={open}><Icon className="h-4 w-4 shrink-0 text-muted-foreground" />{a.name}</Button>}
      {onOnly && <Button variant="link" onClick={onOnly} aria-label={`Show only ${a.name}`} className="ml-2 h-auto p-0 text-xs font-normal">Show only</Button>}
    </td>
    {view === "provider" ? <ProviderCells c={a.c} onOpen={onOpen} /> : <AggCells c={a.c} onOpen={onOpen} />}
  </tr>;
}

function Group({ span, label }: { span: number; label: string }) {
  return <th scope="colgroup" colSpan={span} className="border-l px-3 pt-2 text-center text-[10px] font-bold uppercase tracking-wider">{label}</th>;
}
function Head({ label, help }: { label: string; help: string }) {
  return <th scope="col" className="px-3 py-2 text-right font-medium tabular-nums"><span className="inline-flex items-center gap-1">{label}<Tip text={help} /></span></th>;
}
type Step = { label: string; value: number | null; help: string; note?: string };
const FUNNEL_TONES = ["bg-primary/20", "bg-primary/15", "bg-primary/10", "bg-primary/[0.06]"];
// Chevron segments on wide screens: every step but the first has a notch on its left, every step but the last a point on its right.
const CHEVRON = "md:[clip-path:polygon(0_0,calc(100%-16px)_0,100%_50%,calc(100%-16px)_100%,0_100%,16px_50%)]";
const CHEVRON_FIRST = "md:[clip-path:polygon(0_0,calc(100%-16px)_0,100%_50%,calc(100%-16px)_100%,0_100%)]";
const CHEVRON_LAST = "md:[clip-path:polygon(0_0,100%_0,100%_100%,0_100%,16px_50%)]";
/** Horizontal funnel, steps left to right; each step says how it follows from the one before. */
function Funnel({ steps }: { steps: Step[] }) {
  const failed = useContext(FailedCtx);
  return <ol className="flex flex-col gap-1 p-3 md:flex-row md:gap-0">
    {steps.map((st, i) => <li key={st.label} className={cn("min-w-0 flex-1 rounded-lg px-4 py-3 md:rounded-none md:py-4", i > 0 && "md:-ml-2 md:pl-8", i < steps.length - 1 && "md:pr-8", FUNNEL_TONES[i] ?? FUNNEL_TONES[FUNNEL_TONES.length - 1], steps.length === 1 ? "" : i === 0 ? CHEVRON_FIRST : i === steps.length - 1 ? CHEVRON_LAST : CHEVRON)}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">{st.label}<Tip text={st.help} /></div>
      <div className="mt-1 text-3xl font-bold tabular-nums">{st.value === null ? (failed ? "—" : "…") : fmt(st.value)}</div>
      {st.note && <div className="mt-1.5 text-[11px] leading-snug text-muted-foreground tabular-nums">{st.note}</div>}
    </li>)}
  </ol>;
}
const pctOf = (n: number, d: number) => d ? Math.round(n / d * 100) : 0;

const SOURCES = ["all", "voice", "qr", "bulk", "self"] as const;
type Tab = "summary" | "breakdown" | "insights";
type Saved = { tab: Tab; time: Filters["time"]; custom: { from: string; to: string }; view: View; source: (typeof SOURCES)[number]; area: Area; group: Level | null; leave: { big: boolean; jobstack: boolean } };
const LEVELS: Level[] = ["district", "org", "coord", "qr"];
// Period, view, source, district and Group by survive a refresh or Back in this tab (sessionStorage), per page and district.
function readSaved(key: string): Partial<Saved> {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(key) ?? "{}") as Partial<Saved>;
    return {
      time: PERIODS.some(([k]) => k === v.time) ? v.time : undefined,
      custom: typeof v.custom?.from === "string" && typeof v.custom?.to === "string" ? { from: v.custom.from, to: v.custom.to } : undefined,
      view: v.view === "seeker" || v.view === "provider" ? v.view : undefined,
      source: SOURCES.includes(v.source as Saved["source"]) ? v.source : undefined,
      area: v.area === "all" || v.area === OTHER_UP || UP_DISTRICT_NAMES.includes(v.area as string) ? v.area : undefined,
      group: LEVELS.includes(v.group as Level) ? v.group : undefined,
      tab: v.tab === "summary" || v.tab === "breakdown" || v.tab === "insights" ? v.tab : undefined,
      leave: v.leave ? { big: v.leave.big === true, jobstack: v.leave.jobstack === true } : undefined,
    };
  } catch { return {}; }
}
const readTime = (t?: number) => t ? new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : null;
function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

/** Who the page is for. The server limits every count to that scope; this only picks labels and Group by choices. */
type ScopeKind = "district" | "owner" | "coordinator";
const LEVEL_LABEL: Record<Level, string> = { district: "District", org: "Organisation", coord: "Coordinator", qr: "QR code" };

export function UnifiedBluedots({ district, title = "My Blue Dots", jfcArea = false, scopeKind = "district", scopeName, stateMenu }: {
  district: string; title?: string;
  /** UP JFC login: the server limits it to Ghaziabad + Noida coordinators. */ jfcArea?: boolean;
  scopeKind?: ScopeKind; /** Organisation or coordinator name for owner and coordinator logins. */ scopeName?: string;
  /** Admin's State picker, shown first in the toolbar. */ stateMenu?: ReactNode;
}) {
  const instance = instanceOf(district) ?? "UP";
  const jfcUp = jfcArea && instance === "UP";
  const storeKey = `bluedots_filters_${title}_${scopeKind}_${district}`;
  const [saved] = useState(() => readSaved(storeKey));
  // The user's own Group by pick; null = the default for the district filter.
  const [group, setGroup] = useState<Level | null>(saved.group ?? null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<Filters>({ time: saved.time ?? "last_15_days", signal: "all", status: "all" });
  const [custom, setCustom] = useState(saved.custom ?? { from: "", to: "" });
  // A coordinator has one arm, so it has no district choice.
  const [area, setAreaState] = useState<Area>(scopeKind === "coordinator" ? "all" : saved.area ?? "all");
  // District rows only make sense across districts: All UP groups by district unless the user picked otherwise
  // (a JFC login sees just Ghaziabad + Noida, so it starts by organisation); one district falls back to Organisation.
  const districtOk = instance === "UP" && area === "all" && scopeKind !== "coordinator";
  const levels: Level[] = scopeKind === "coordinator" ? ["coord", "qr"] : scopeKind === "owner" ? [...(districtOk ? ["district" as Level] : []), "coord", "qr"] : [...(districtOk ? ["district" as Level] : []), "org", "coord", "qr"];
  const fallback: Level = districtOk && !jfcUp ? "district" : scopeKind === "district" ? "org" : "coord";
  const level: Level = group && levels.includes(group) ? group : fallback;
  // Row ids differ per level and district, so open rows are closed when either changes.
  const setArea = (a: Area) => { setAreaState(a); setOpen(new Set()); };
  const setLevel = (l: Level) => { setGroup(l); setOpen(new Set()); };
  const [view, setView] = useState<View>(saved.view ?? "seeker");
  const [source, setSource] = useState<Saved["source"]>(saved.source ?? "all");
  // Off by default so the figures match what the page always showed; on, they drop big employers or the Feb 2026 JobStack load.
  const [tab, setTab] = useState<Tab>(saved.tab ?? "summary");
  const [leave, setLeave] = useState(saved.leave ?? { big: false, jobstack: false });
  useEffect(() => {
    try { window.sessionStorage.setItem(storeKey, JSON.stringify({ tab, time: filters.time, custom, view, source, area, group, leave } satisfies Saved)); } catch { /* ignore */ }
  }, [storeKey, tab, filters.time, custom, view, source, area, group, leave]);
  const [more, setMore] = useState(false);
  useEffect(() => { try { setMore(window.localStorage.getItem("bluedots_more_details") === "1"); } catch { /* ignore */ } }, []);
  const toggleMore = (on: boolean) => { setMore(on); try { window.localStorage.setItem("bluedots_more_details", on ? "1" : "0"); } catch { /* ignore */ } };
  const [drawer, setDrawer] = useState<DrawerSpec | null>(null);
  const [find, setFind] = useState("");
  const tableRef = useRef<HTMLDivElement>(null);
  const currentIstDate = useCurrentIstDate();
  // Source narrows seekers only; MSME counts never depend on it.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- currentIstDate re-anchors open periods at IST midnight
  const scope = useMemo(() => ({ ...(filters.time === "custom" ? customRange(custom.from, custom.to) : timeRange(filters.time, Date.now())), source: source === "all" ? null : source }), [filters.time, custom, source, currentIstDate]);
  // Organisation and coordinator names only; every number comes from the one live read below.
  const live = useLiveRollup(instance);
  const extrasFn = useServerFn(fetchDistrictExtras);
  // Set by Refresh only, so that one read skips the server's 2-minute shared table cache.
  const freshNext = useRef(false);
  const leaveArgs = { leaveBig: leave.big, leaveJobstack: leave.jobstack };
  const extrasQ = useQuery({ queryKey: ["district-extras", instance, scope.from ?? "", scope.to ?? "", scope.source ?? "", leave.big, leave.jobstack], queryFn: () => { const fresh = freshNext.current; freshNext.current = false; return extrasFn({ data: { instance, ...scope, ...leaveArgs, fresh } }); }, placeholderData: (prev, prevQuery) => prevQuery?.queryKey[1] === instance ? prev : undefined, staleTime: 5 * 60_000, retry: 1 });
  // The window of the same length just before: deltas and "Needs attention". The server shares one table read, so this costs no extra read.
  const prevWin = useMemo(() => previousWindow(scope.from, scope.to, Date.now()), [scope.from, scope.to]);
  const prevQ = useQuery({ queryKey: ["district-extras", instance, prevWin?.from ?? "", prevWin?.to ?? "", scope.source ?? "", leave.big, leave.jobstack], queryFn: () => extrasFn({ data: { instance, from: prevWin!.from, to: prevWin!.to, source: scope.source, ...leaveArgs } }), enabled: !!prevWin, staleTime: 5 * 60_000, retry: 1 });
  const extras = extrasQ.data;
  const prev = prevWin ? prevQ.data : undefined;
  const windowed = !!scope.from || !!scope.to || !!scope.source;
  const coordDistricts = useMemo(() => extras?.coordDistricts ?? {}, [extras?.coordDistricts]);
  const inArea = (c: { id: string; name: string }, orgName: string) => area === "all" || districtOfCoord(c, orgName, coordDistricts) === area;
  const toggle = (id: string) => setOpen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Rows with nothing to show in this view are hidden; organisation rows add up all their coordinators.
  const liveOrgs = useMemo(() => {
    const sum = (ids: string[]) => extras ? sumArms(ids.map(id => extras.arms[id])) : undefined;
    const shows = (c?: ArmCounts) => !c || (view === "provider" ? (windowed ? c.employers.joined + c.posts.periodLive > 0 : c.employers.joined + c.posts.live + c.posts.draft > 0) : !windowed || c.seekers.signedUp > 0);
    // A district shows only its own coordinators, so an organisation working in two districts splits between them.
    return live.orgs.map(o => {
      const mine = o.coordinators.filter(c => inArea(c, o.name));
      const ids = mine.map(c => c.id);
      return { id: o.id, name: o.name, ids, c: sum(ids), coords: mine.map(c => ({ id: c.id, name: c.name, ids: [c.id], c: sum([c.id]) })).filter(c => shows(c.c)) };
    }).filter(o => o.coords.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inArea reads area and coordDistricts, both listed
  }, [live.orgs, extras, view, windowed, area, coordDistricts]);
  // Remembered per district, so switching district never shows the previous one's organisations.
  const lastOrgs = useRef<{ instance: string; orgs: typeof liveOrgs }>({ instance, orgs: [] });
  useEffect(() => { if (liveOrgs.length) lastOrgs.current = { instance, orgs: liveOrgs }; }, [liveOrgs, instance]);
  const orgs = liveOrgs.length ? liveOrgs : live.loading && lastOrgs.current.instance === instance ? lastOrgs.current.orgs : [];
  const coords = useMemo(() => orgs.flatMap(o => o.coords), [orgs]);
  // Every coordinator in the area, shown or not, with its name: QR row labels and "Needs attention".
  // eslint-disable-next-line react-hooks/exhaustive-deps -- inArea reads area and coordDistricts, both listed
  const areaCoords = useMemo(() => live.orgs.flatMap(o => o.coordinators.filter(c => inArea(c, o.name)).map(c => ({ id: c.id, name: scopeKind === "district" ? `${c.name} · ${o.name}` : c.name, short: c.name }))), [live.orgs, area, coordDistricts, scopeKind]);
  const areaQrs = useMemo(() => {
    if (!extras) return [];
    const names = new Map(areaCoords.map(c => [c.id, c.short] as const));
    // A QR link with no coordinator has no district, so it shows only under All UP (else its people would be in no row).
    return extras.qrs.filter(q => q.coordinatorId ? names.has(q.coordinatorId) : area === "all").map(q => ({ id: q.id, name: q.coordinatorId ? `${q.title} · ${names.get(q.coordinatorId)}` : q.title }));
  }, [extras, areaCoords, area]);
  // QR level: one row per QR link of the coordinators in the chosen area, plus everyone who joined without a QR link.
  const qrRows = useMemo((): Agg[] => {
    if (!extras) return [];
    const shows = (c?: ArmCounts) => hasCounts(c, view, windowed);
    const rows = areaQrs.map(q => ({ ...q, ids: [q.id], c: extras.qrArms[q.id] })).filter(r => shows(r.c)).sort((x, y) => x.name.localeCompare(y.name));
    const none = extras.qrArms[NO_QR];
    return area === "all" && shows(none) ? [...rows, { id: NO_QR, name: "Not from a QR code", ids: [NO_QR], c: none }] : rows;
  }, [extras, areaQrs, view, windowed, area]);
  // People and MSMEs with no coordinator organisation: in the "all" total, so they get their own row there.
  const unlinked = extras && area === "all" && hasCounts(extras.arms[UNATTRIBUTED], view, windowed) ? { id: UNATTRIBUTED, name: "Not linked to an organisation", ids: [UNATTRIBUTED], c: extras.arms[UNATTRIBUTED] } : null;
  // Totals add up every arm in the chosen area, shown or not. The server already limits arms to the login's scope.
  const sumArea = (src?: { arms: Record<string, ArmCounts> }) => src ? (area === "all" ? sumArms(Object.values(src.arms)) : sumArms(areaCoords.map(c => src.arms[c.id]))) : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sumArea reads area and areaCoords, both listed
  const total = useMemo(() => sumArea(extras), [extras, area, areaCoords]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sumArea reads area and areaCoords, both listed
  const prevTotal = useMemo(() => sumArea(prev), [prev, area, areaCoords]);
  const quiet = useMemo(() => extras && prev ? wentQuiet(areaCoords, extras.arms, prev.arms) : [], [extras, prev, areaCoords]);
  const quietQrs = useMemo(() => extras && prev ? wentQuiet(areaQrs, extras.qrArms, prev.qrArms) : [], [extras, prev, areaQrs]);
  const top = useMemo(() => extras ? topLive(areaCoords, extras.arms) : [], [extras, areaCoords]);
  // District choices: the UP districts that have a coordinator here, then Other UP when some have none.
  const areaOptions = useMemo((): [Area, string][] => {
    const found = new Set(live.orgs.flatMap(o => o.coordinators.map(c => districtOfCoord(c, o.name, coordDistricts))));
    return [["all", jfcUp ? "Ghaziabad + Noida" : scopeKind === "district" ? "All UP" : "All districts"], ...UP_DISTRICT_NAMES.filter(d => found.has(d)).map((d): [Area, string] => [d, d]), ...(found.has(OTHER_UP) ? [[OTHER_UP, "Other UP"] as [Area, string]] : [])];
  }, [live.orgs, coordDistricts, jfcUp, scopeKind]);
  const periodLabel = filters.time === "custom" ? customLabel(custom.from, custom.to) : PERIODS.find(([k]) => k === filters.time)?.[1] ?? "";
  const areaLabel = instance === "UP" ? areaOptions.find(([k]) => k === area)?.[1] ?? area : district;
  const scopeLabel = scopeKind === "district" ? areaLabel : [scopeName, area !== "all" ? areaLabel : null].filter(Boolean).join(" · ");
  const T = total?.seekers, E = total?.employers, P = total?.posts, F = T?.fields;
  const refreshAll = () => { live.refresh(); freshNext.current = true; void extrasQ.refetch(); if (prevWin) void prevQ.refetch(); };
  // The drawer: the whole page (the District filter's coordinators when one is picked), or one table row.
  const pageIds = area === "all" ? null : areaCoords.map(c => c.id);
  const openFor = (rowLabel: string, ids: string[] | null, byQr = false): OpenNumber => (metric, mTitle, expected) => setDrawer({ metric, title: mTitle, rowLabel, ids, byQr, expected });
  const openPage = openFor("Total", pageIds);
  const drawerNames = useMemo(() => new Map<string, string>([...areaCoords.map(c => [c.id, c.name] as [string, string]), ...(extras?.qrs ?? []).map(q => [q.id, q.title] as [string, string])]), [areaCoords, extras?.qrs]);

  const drill = (c: Agg) => view === "provider" ? <ProviderRows instance={instance} coordId={c.id} from={scope.from} to={scope.to} loc={c.c?.posts} /> : <SeekerRows instance={instance} coordId={c.id} filters={filters} from={scope.from} to={scope.to} source={scope.source} fc={c.c?.seekers.fields} />;
  const needle = find.trim().toLowerCase();
  const hit = (name: string) => name.toLowerCase().includes(needle);
  // `single` is decided before the search, so an organisation narrowed down to one coordinator still opens like an organisation.
  const shownOrgs = orgs.map(o => ({ ...o, single: o.coords.length === 1, coords: !needle || hit(o.name) ? o.coords : o.coords.filter(c => hit(c.name)) })).filter(o => o.coords.length);
  const shownCoords = needle ? coords.filter(c => hit(c.name)) : coords;
  // District level: each UP district, then the organisations working there (only their coordinators in that district), then those coordinators.
  const sumOf = (ids: string[]) => extras ? sumArms(ids.map(id => extras.arms[id])) : undefined;
  const byDistrict = level === "district" ? districtTree(orgs, (c, orgName) => districtOfCoord(c, orgName, coordDistricts), [...UP_DISTRICT_NAMES.map((d): [string, string] => [d, d]), [OTHER_UP, "Other UP"]], needle)
    .map(d => ({ ...d, c: sumOf(d.ids), orgs: d.orgs.map(o => ({ ...o, c: sumOf(o.ids) })) })) : [];
  /** `only`: the District filter value a District row's "Show only" action picks. */
  type Entry = { key: string; a: Agg; depth: number; openId: string; drillOf?: Agg; flat?: boolean; only?: Area };
  // Owner and coordinator logins skip the organisation level: it is always their own.
  const coordName = (o: { name: string }, c: { name: string }) => scopeKind === "district" ? `${o.name} · ${c.name}` : c.name;
  const entries: Entry[] = level === "qr"
    ? qrRows.filter(r => !needle || hit(r.name)).map(r => ({ key: r.id, a: r, depth: 0, openId: r.id, flat: true }))
    : level === "org"
    ? shownOrgs.flatMap((o): Entry[] => o.single && o.coords[0]
      ? [{ key: o.id, a: { ...o, name: coordName(o, o.coords[0]) }, depth: 0, openId: o.coords[0].id, drillOf: o.coords[0] }]
      : [{ key: o.id, a: o, depth: 0, openId: o.id }, ...(open.has(o.id) || (!!needle && !hit(o.name)) ? o.coords.map(c => ({ key: c.id, a: c, depth: 1, openId: c.id, drillOf: c })) : [])])
    : level === "district"
    ? byDistrict.flatMap((d): Entry[] => {
      const row: Entry = { key: d.id, a: d, depth: 0, openId: d.id, only: d.key };
      if (!(open.has(d.id) || d.open)) return [row];
      if (scopeKind !== "district") return [row, ...d.orgs.flatMap(o => o.coords.map((c): Entry => ({ key: `${o.id}|${c.id}`, a: c, depth: 1, openId: `${d.id}|${c.id}`, drillOf: c })))];
      // A one-coordinator organisation is one row, unless the search narrowed a bigger one down to one.
      return [row, ...d.orgs.flatMap((o): Entry[] => o.ids.length === 1 && o.coords[0]
        ? [{ key: o.id, a: { ...o, name: `${o.name} · ${o.coords[0].name}` }, depth: 1, openId: `${d.id}|${o.coords[0].id}`, drillOf: o.coords[0] }]
        : [{ key: o.id, a: o, depth: 1, openId: o.id }, ...(open.has(o.id) || o.open ? o.coords.map(c => ({ key: `${o.id}|${c.id}`, a: c, depth: 2, openId: `${d.id}|${c.id}`, drillOf: c })) : [])])];
    })
    : shownCoords.map(c => ({ key: c.id, a: c, depth: 0, openId: c.id, drillOf: c }));
  if (level !== "qr" && unlinked && (!needle || hit(unlinked.name))) entries.push({ key: UNATTRIBUTED, a: unlinked, depth: 0, openId: UNATTRIBUTED, flat: true });
  // Not while the first read of counts is in flight, when QR rows are still empty.
  const noEntries = entries.length === 0 && !extrasQ.isPending && !live.loading;
  const findLabel = level === "qr" ? "Find a QR code or coordinator" : level === "district" ? "Find a district, organisation or coordinator" : level === "coord" ? "Find a coordinator" : "Find an organisation or coordinator";
  const emptyText = needle ? `Nothing matches “${find.trim()}”.` : `Nothing to show for ${scopeLabel} · ${periodLabel}.`;
  const activeCount = Number(!!needle) + Number(filters.time !== "last_15_days" && (filters.time !== "custom" || !!custom.from || !!custom.to)) + Number(source !== "all") + Number(area !== "all") + Number(leave.big) + Number(leave.jobstack);
  const vals = view === "provider" ? providerVals : seekerVals;
  const exportCsv = () => {
    const head = ["Level", "Name", ...vals(undefined, more).map(v => v.pct ? `${v.label} (%)` : v.label)];
    const lvl = (e: Entry) => e.flat ? (level === "qr" ? "QR code" : "Not linked") : e.drillOf ? "Coordinator" : level === "district" && e.depth === 0 ? "District" : "Organisation";
    const cells = (c?: ArmCounts) => vals(c, more).map(v => v.dash ? "" : v.n ?? "");
    const rows = entries.map(e => [lvl(e), e.a.name, ...cells(e.a.c)]);
    const leftOut = [leave.big && "big employers", leave.jobstack && "Feb 2026 JobStack load"].filter(Boolean).join(" and ");
    downloadCsv(`my-blue-dots-${view === "provider" ? "msmes" : "seekers"}-${scopeLabel}-${periodLabel}.csv`.replace(/[^a-z0-9.+-]+/gi, "-").toLowerCase(), toCsv([[`${title} · ${scopeLabel} · ${periodLabel}${leftOut ? ` · leaving out ${leftOut}` : ""}`], head, ...rows, [], ["Total", "", ...cells(total)]]));
  };
  const pick = (id: string, kind: "coord" | "qr") => {
    const name = kind === "qr" ? areaQrs.find(q => q.id === id)?.name : areaCoords.find(c => c.id === id)?.short;
    setLevel(kind);
    setFind(name ?? "");
    if (kind === "coord") setOpen(new Set([id]));
    setTab("breakdown");
    tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const tableNote = live.isError || (!live.loading && !live.available)
    ? <SectionError text={live.error instanceof Error && live.error.message ? `Couldn't load organisation names: ${live.error.message}.` : "Couldn't load organisation names."} retry={live.retry} />
    : live.loading && !orgs.length ? <div className="space-y-2 p-4" aria-label="Loading breakdown"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-4/5" /></div>
    : null;
  const sizeBtn = "h-11 md:h-9";

  return <TooltipProvider delayDuration={150}><FailedCtx.Provider value={extrasQ.isError && !extras}><MoreCtx.Provider value={more}><QrFieldsCtx.Provider value={extras?.qrFields}><section className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0"><h1 className="text-2xl font-bold sm:text-3xl">{title}</h1><p className="break-words text-sm text-muted-foreground">{scopeLabel} · {periodLabel}</p>
        {P && <p className="mt-1 inline-flex flex-wrap items-center gap-x-1.5 text-sm"><span className="font-medium">Open today:</span>
          <NumButton n={P.openings} metric="openPosts" title="Job posts open today" onOpen={(m, t) => openPage(m, t, P.live)} className="font-semibold text-blue-600 dark:text-blue-400" /> vacancies ·
          <NumButton n={total!.open.profiles} metric="openProfiles" title="Live profiles today" onOpen={openPage} className="font-semibold text-emerald-600 dark:text-emerald-400" /> live profiles<Tip text={DEFINE.openToday} /></p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {readTime(extras?.readAt) && <span className="text-xs text-muted-foreground" title="When the dashboard last read the tables, not when the source was updated">Read {readTime(extras?.readAt)} IST</span>}
        <Button variant="outline" size="sm" className={sizeBtn} onClick={refreshAll} disabled={extrasQ.isFetching}><RefreshCw className={cn("mr-2 h-4 w-4", extrasQ.isFetching && "animate-spin motion-reduce:animate-none")} />Refresh</Button>
        <Button variant="outline" size="sm" className={sizeBtn} onClick={exportCsv} disabled={!extras || !entries.length}><FileDown className="mr-2 h-4 w-4" />Export CSV</Button>
      </div>
    </div>

    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2.5">
      {stateMenu}
      <FilterMenu label="Period" value={filters.time} options={PERIODS} onValueChange={v => setFilters(f => ({ ...f, time: v }))} size="lg" />
      {filters.time === "custom" && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Input type="date" aria-label="From date" value={custom.from} max={custom.to || undefined} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} className="h-9 w-36 text-xs" />to<Input type="date" aria-label="To date" value={custom.to} min={custom.from || undefined} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} className="h-9 w-36 text-xs" /></span>}
      {scopeKind !== "coordinator" && (instance === "UP" ? <FilterMenu label="District" value={area} options={areaOptions} onValueChange={setArea} /> : <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium"><MapPin className="h-3.5 w-3.5" />{district}</span>)}
      <FilterMenu label="Seeker source" value={source} options={[["all", "All"], ["voice", "Bot call"], ["qr", "QR scan"], ["bulk", "Bulk upload"], ["self", "Self sign-up"]]} onValueChange={setSource} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" size="sm" className={cn("h-11 text-xs md:h-9", (leave.big || leave.jobstack) && "border-primary text-primary")}>More filters{leave.big || leave.jobstack ? ` (${Number(leave.big) + Number(leave.jobstack)})` : ""}<ChevronDown className="ml-1 h-3.5 w-3.5" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-w-xs">
          {([["big", "Leave out big employers (100+ openings)", DEFINE.bigEmployers], ["jobstack", "Leave out Feb 2026 JobStack load", DEFINE.jobstack]] as const).map(([k, label, help]) => <DropdownMenuCheckboxItem key={k} checked={leave[k]} onCheckedChange={v => setLeave(l => ({ ...l, [k]: v === true }))} onSelect={e => e.preventDefault()} className="flex-col items-start gap-0.5">
            <span className="text-sm">{label}</span><span className="text-[11px] text-muted-foreground">{help}</span>
          </DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="flex-1" />
      {activeCount > 0 && <Button variant="ghost" className="inline-flex h-auto min-h-11 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground md:min-h-0" onClick={() => { setFilters({ time: "last_15_days", signal: "all", status: "all" }); setCustom({ from: "", to: "" }); setSource("all"); setArea("all"); setFind(""); setLeave({ big: false, jobstack: false }); }}><X className="h-3 w-3" />Clear filters ({activeCount})</Button>}
    </div>

    {extrasQ.isError && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{extras ? "Couldn't refresh; showing earlier numbers" : "Couldn't load the counts"}{extrasQ.error instanceof Error ? `: ${extrasQ.error.message}` : ""}. <button type="button" className="font-medium underline" onClick={refreshAll}>Try again</button></p>}

    <Tabs value={tab} onValueChange={v => setTab(v as Tab)} className="space-y-4">
      <TabsList className="h-auto w-full justify-start sm:w-auto">
        <TabsTrigger value="summary" className="min-h-11 flex-1 px-4 text-sm sm:flex-none md:min-h-9">Summary</TabsTrigger>
        <TabsTrigger value="breakdown" className="min-h-11 flex-1 px-4 text-sm sm:flex-none md:min-h-9">Breakdown</TabsTrigger>
        <TabsTrigger value="insights" className="min-h-11 flex-1 px-4 text-sm sm:flex-none md:min-h-9">Insights</TabsTrigger>
      </TabsList>
      <TabsContent value="summary" className={cn("mt-0 space-y-6", extrasQ.isPlaceholderData && "opacity-60 transition-opacity")}>
        <Headline total={total} prev={prevTotal} days={prevWin && prev ? prevWin.days : null} unlinked={scopeKind === "district" && area === "all" ? extras?.arms[UNATTRIBUTED] : undefined} failed={extrasQ.isError && !extras} onOpen={openPage} />
        {leave.big && !!extras?.bigLeftOut && <p className="text-xs text-muted-foreground">{fmt(extras.bigLeftOut)} big employers left out, with their people's job posts.</p>}
        <AboutNumbers />
      </TabsContent>
      <TabsContent value="breakdown" className="mt-0">
      <div ref={tableRef} className="scroll-mt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto"><Seg value={view} options={[["seeker", "Seekers"], ["provider", "MSMEs"]]} onChange={setView} label="Show seekers or MSMEs" /></div>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-xs md:min-h-0"><Checkbox checked={more} onCheckedChange={v => toggleMore(v === true)} />Show more details</label>
          {levels.length > 1 && <FilterMenu label="Group by" value={level} options={levels.map((l): [Level, string] => [l, LEVEL_LABEL[l]])} onValueChange={setLevel} active={false} />}
          <label className="relative inline-flex w-full items-center sm:w-auto"><Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted-foreground" /><Input value={find} onChange={e => setFind(e.target.value)} placeholder={findLabel} aria-label={findLabel} className="h-11 w-full pl-7 text-xs sm:h-9 sm:w-64" /></label>
        </div>
        {tableNote ? <div className="rounded-xl border bg-card">{tableNote}</div> : <>
          <div className={cn("space-y-2 md:hidden", extrasQ.isFetching && "opacity-60 transition-opacity")}>
            {entries.map(e => <MobileCard key={e.key} a={e.a} depth={e.depth} open={open.has(e.openId)} onToggle={() => toggle(e.openId)} view={view} expandable={!e.flat} onOnly={e.only ? () => setArea(e.only!) : undefined} onOpen={openFor(e.a.name, e.a.ids, level === "qr")}>
              {e.drillOf && open.has(e.openId) && <div className="overflow-x-auto border-t"><table className="w-full text-sm"><tbody>{drill(e.drillOf)}</tbody></table></div>}
            </MobileCard>)}
            {noEntries && <p className="rounded-xl border bg-card px-3 py-6 text-center text-sm text-muted-foreground">{emptyText}</p>}
          </div>
          <div className={cn("hidden overflow-auto rounded-xl border bg-card md:block", extrasQ.isFetching && "opacity-60 transition-opacity")}>
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                {view === "provider" ? <>
                  <tr><th scope="col" rowSpan={2} className="sticky left-0 z-10 bg-muted px-3 py-2 text-left align-bottom font-medium">Name</th><Group span={2} label="MSMEs who joined" /><Group span={more ? 7 : 2} label="Jobs posted" /></tr>
                  <tr>{providerVals(undefined, more).map(v => <Head key={v.label} label={v.label} help={v.help} />)}</tr>
                </> : <>
                  <tr><th scope="col" rowSpan={2} className="sticky left-0 z-10 bg-muted px-3 py-2 text-left align-bottom font-medium">Name</th><Group span={more ? 10 : 5} label={`Seekers who signed up · ${periodLabel}`} /></tr>
                  <tr>{seekerVals(undefined, more).map(v => <Head key={v.label} label={v.label} help={v.help} />)}</tr>
                </>}
              </thead>
              <tbody>
                {entries.map(e => <Fragment key={e.key}>
                  <AggRow a={e.a} depth={e.depth} open={open.has(e.openId)} onToggle={() => toggle(e.openId)} view={view} expandable={!e.flat} onOnly={e.only ? () => setArea(e.only!) : undefined} onOpen={openFor(e.a.name, e.a.ids, level === "qr")} />
                  {e.drillOf && open.has(e.openId) && drill(e.drillOf)}
                </Fragment>)}
                {noEntries && <tr><td colSpan={(more ? COLS_MORE : COLS)[view]} className="px-3 py-6 text-center text-muted-foreground">{emptyText}</td></tr>}
              </tbody>
            </table>
          </div>
        </>}
        <p className="text-xs text-muted-foreground">Rows add up to the Summary figures for {scopeLabel} · {periodLabel}. {level === "qr" ? `QR rows count the people and MSMEs who signed up through each QR link.${area === "all" ? "" : " People who joined without a QR link are in the figures but have no row here."}` : level === "district" ? "Open a district to see who works there, then a coordinator for its QR codes and people." : "Open a coordinator to see its QR codes and people."}{instance === "UP" && area !== "all" && scopeKind === "district" ? " People and MSMEs not linked to an organisation have no district, so they count only under All UP." : ""}</p>
      </div>
      </TabsContent>
      <TabsContent value="insights" className={cn("mt-0 space-y-6", extrasQ.isPlaceholderData && "opacity-60 transition-opacity")}>
        <SectionCard title={<span className="inline-flex flex-wrap items-center gap-2">How far they got <span className="text-xs font-normal text-muted-foreground">{scopeLabel} · {periodLabel}</span></span>} aside={<Seg value={view} options={[["seeker", "Seekers"], ["provider", "MSMEs"]]} onChange={setView} size="lg" label="Show seekers or MSMEs" />}>
          {view === "seeker" ? <div className="grid md:grid-cols-[3fr_2fr] md:divide-x">
            <Funnel steps={[
              { label: "Signed up", value: T?.signedUp ?? null, help: DEFINE.signedUp, note: "Each person counted once" },
              { label: "Started a profile", value: T?.started ?? null, help: DEFINE.started, note: T ? `${pctOf(T.started, T.signedUp)}% of signed up` : undefined },
              { label: "Live", value: T?.live ?? null, help: DEFINE.live, note: T ? `${pctOf(T.live, T.signedUp)}% of signed up` : undefined },
              { label: "Applied", value: T?.applied ?? null, help: DEFINE.applied, note: T ? `${pctOf(T.applied, T.signedUp)}% of signed up` : undefined },
            ]} />
            {F && F.total > 0 ? <FieldCompletionPanel fc={F} /> : <p className="px-4 py-6 text-center text-xs text-muted-foreground">{F ? "No live profiles in this period, so no completeness to show." : "…"}</p>}
          </div> : <div className="grid md:grid-cols-2 md:divide-x">
            <div>
              <p className="px-4 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">MSMEs who joined in the period</p>
              <Funnel steps={[
                { label: "MSMEs joined", value: E?.joined ?? null, help: DEFINE.joined, note: "Each business counted once" },
                { label: "With a live job", value: E?.withLiveJob ?? null, help: DEFINE.withLiveJob, note: E ? `${pctOf(E.withLiveJob, E.joined)}% of joined` : undefined },
              ]} />
            </div>
            <div>
              <p className="px-4 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Jobs posted in the period</p>
              <Funnel steps={[
                { label: "Live jobs posted", value: P?.periodLive ?? null, help: DEFINE.periodLive, note: P ? `by ${fmt(P.periodMsmes)} MSMEs` : undefined },
                { label: "Open positions", value: P?.periodOpenings ?? null, help: DEFINE.periodOpenings, note: P?.periodLive ? `${(P.periodOpenings / P.periodLive).toFixed(1)} per job` : undefined },
                { label: "With a real location", value: P?.periodLocated ?? null, help: DEFINE.periodLocated, note: P ? `${pctOf(P.periodLocated, P.periodLive)}% of live jobs` : undefined },
              ]} />
            </div>
          </div>}
        </SectionCard>
        <div className="grid gap-4 lg:grid-cols-3">
          <TrendCard trend={extras?.trend} loading={extrasQ.isPending} error={extrasQ.isError} retry={refreshAll} className="lg:col-span-2" />
          <AttentionCard quiet={quiet} quietQrs={quietQrs} top={top} days={prevWin?.days ?? null} loading={extrasQ.isPending || (!!prevWin && prevQ.isPending) || live.loading} onPick={pick} />
        </div>
        <div className={cn("grid gap-4", instance === "UP" && extras?.zones && (area === "all" || area === "Ghaziabad") && "lg:grid-cols-2")}>
          <TopJobsCard data={extras?.topJobs} loading={extrasQ.isPending} error={extrasQ.isError} retry={refreshAll} periodLabel={periodLabel} note={area !== "all" ? `Covers everyone on this page, not only ${areaLabel}.` : undefined} />
          {instance === "UP" && extras?.zones && (area === "all" || area === "Ghaziabad") && <ZonesCard zones={extras.zones} />}
        </div>
      </TabsContent>
    </Tabs>
    <NumberDrawer spec={drawer} onClose={() => setDrawer(null)} instance={instance} scope={scope} leave={leave} names={drawerNames} areaLabel={scopeLabel} periodLabel={periodLabel} />
  </section></QrFieldsCtx.Provider></MoreCtx.Provider></FailedCtx.Provider></TooltipProvider>;
}
