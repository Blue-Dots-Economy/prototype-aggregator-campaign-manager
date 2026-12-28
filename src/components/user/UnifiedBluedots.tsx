import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, ChevronDown, ChevronRight, LoaderCircle, MapPin, RefreshCw, Sparkles, Users, AlertTriangle, PauseCircle, X, Download, Info, Search } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useLiveRollup, Freshness, LiveState } from "./live-rollup";
import { fetchScopedSeekers, fetchCoordinatorQrs, fetchProviderFieldCompletion, fetchScopedProviders, type ScopedSeekerRow, type FieldCompletion, type QrRow, type ProviderFieldCompletion, type ProviderRow, type ScopedProviders } from "@/lib/scoped-seekers.functions";
import { fetchDistrictExtras } from "@/lib/district-extras.functions";
import { upDistrictOf, UP_DISTRICT_NAMES, NO_QR, UNATTRIBUTED, sumArms, type ArmCounts, type ArmSeekers, type QrFields } from "@/lib/district-extras.model";
import { istDateKey, v2TimeRange } from "@/lib/bluedots-v2.model";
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
function Num({ n, tone = "" }: { n?: number; tone?: string }) {
  const failed = useContext(FailedCtx);
  return <td className={cn(td, n ? tone : "text-muted-foreground")}>{n === undefined ? (failed ? "—" : "…") : fmt(n)}</td>;
}
type Val = { label: string; n?: number; tone?: string };
/** Whether a flat row (QR or unlinked) has anything to show in this view and period. */
const hasCounts = (c: ArmCounts | undefined, view: View, windowed: boolean) => !!c && (view === "provider" ? (windowed ? c.employers.joined + c.posts.periodLive > 0 : c.employers.joined + c.posts.live + c.posts.draft > 0) : (windowed ? c.seekers.signedUp > 0 : c.seekers.signedUp + c.seekers.live > 0));
function providerVals(c?: ArmCounts): Val[] {
  const e = c?.employers, p = c?.posts;
  return [
    { label: "New MSMEs", n: e?.joined },
    { label: "With a live job", n: e?.withLiveJob, tone: "text-blue-600 dark:text-blue-400" },
    { label: "No live job yet", n: e && e.joined - e.withLiveJob, tone: "text-rose-600 dark:text-rose-400" },
    { label: "Their live vacancies", n: e?.openings },
    { label: "MSMEs that posted", n: p?.periodMsmes },
    { label: "Live postings", n: p?.periodLive, tone: "text-violet-600 dark:text-violet-400" },
    { label: "Live vacancies", n: p?.periodOpenings, tone: "text-emerald-600 dark:text-emerald-400" },
  ];
}
function seekerVals(c?: ArmCounts): Val[] {
  const s = c?.seekers;
  return [
    { label: "Seekers joined", n: s?.signedUp },
    { label: "Profiles created", n: s?.started },
    { label: "Live", n: s?.live, tone: "text-emerald-600 dark:text-emerald-400" },
    { label: "Draft", n: s && s.started - s.live },
    { label: "No location", n: s && s.fields.total - s.fields.location, tone: "text-amber-600 dark:text-amber-400" },
  ];
}
function ProviderCells({ c }: { c?: ArmCounts }) {
  return <>{providerVals(c).map(v => <Num key={v.label} n={v.n} tone={v.tone} />)}</>;
}
function ProviderRows({ instance, coordId, from, to, loc }: { instance: string; coordId: string; from: string | null; to: string | null; loc?: { total: number; located: number } }) {
  const fn = useServerFn(fetchScopedProviders);
  const q = useQuery({ queryKey: ["scoped-providers", instance, coordId, from ?? "", to ?? ""], queryFn: () => fn({ data: { instance, coordinatorId: coordId, from, to } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
  const pfFn = useServerFn(fetchProviderFieldCompletion);
  const pfq = useQuery({ queryKey: ["provider-fields", instance, coordId, from ?? "", to ?? ""], queryFn: () => pfFn({ data: { instance, coordinatorId: coordId, from, to } }), staleTime: 5 * 60_000 });
  const qrFn = useServerFn(fetchCoordinatorQrs);
  const qrq = useQuery({ queryKey: ["coord-qrs", instance, coordId], queryFn: () => qrFn({ data: { instance, coordinatorId: coordId } }), staleTime: 5 * 60_000 });
  if (q.isPending) return <tr className="border-t bg-muted/20"><td colSpan={COLS.provider} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading MSMEs…</td></tr>;
  if (q.isError) return <tr className="border-t bg-muted/20"><td colSpan={COLS.provider} className="px-3 py-3 text-xs text-muted-foreground">Couldn't load MSMEs. <Button variant="link" size="sm" onClick={() => void q.refetch()}>Retry</Button></td></tr>;
  const rows = q.data.rows;
  const hasPf = !!pfq.data && pfq.data.total > 0;
  const qrReady = !!qrq.data;
  return <tr className="border-t"><td colSpan={COLS.provider} className="p-0">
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
type Filters = { time: "all" | "custom" | "last_15_days" | "today" | "yesterday" | "this_week" | "last_week" | "this_month" | "last_month"; signal: "all" | ScopedSeekerRow["profileSignal"]; status: "all" | Status };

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
const COLS = { seeker: 7, provider: 8 } as const;
const SHORT: Record<(typeof FIELDS)[number]["key"], string> = { role: "Role", location: "Loc", experience: "Exp", age: "Age", education: "Edu" };
const pctTxt = (p: number) => p < 40 ? "text-rose-600 dark:text-rose-400" : p < 75 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400";
function FieldCell({ fc }: { fc?: FieldCompletion | null }) {
  if (fc === undefined) return <span className="text-xs text-muted-foreground">…</span>;
  if (!fc || !fc.total) return <span className="text-xs text-muted-foreground">—</span>;
  const label = FIELDS.map(f => `${f.label} ${Math.round(fc[f.key] / fc.total * 100)}%`).join(" · ");
  return <span className="inline-flex flex-wrap justify-end gap-x-2 gap-y-0.5 text-[11px] tabular-nums" title={`${label} of ${fmt(fc.total)} live profiles`}>
    {FIELDS.map(f => { const p = Math.round(fc[f.key] / fc.total * 100); return <span key={f.key} className="whitespace-nowrap"><span className="text-muted-foreground">{SHORT[f.key]}</span> <span className={cn("font-semibold", pctTxt(p))}>{p}%</span></span>; })}
  </span>;
}
function AggCells({ c }: { c?: ArmCounts }) {
  return <>
    {seekerVals(c).map(v => <Num key={v.label} n={v.n} tone={v.tone} />)}
    <td className="px-3 py-2.5 text-right"><FieldCell fc={c?.seekers.fields} /></td>
  </>;
}
/** Phone layout: one card per organisation or coordinator, numbers in two columns. */
function MobileCard({ a, depth, open, onToggle, view, expandable = true, onOnly, children }: { a: Agg; depth: number; open: boolean; onToggle: () => void; view: View; expandable?: boolean; onOnly?: () => void; children?: ReactNode }) {
  const Icon = open ? ChevronDown : ChevronRight;
  const vals = view === "provider" ? providerVals(a.c) : seekerVals(a.c);
  const failed = useContext(FailedCtx);
  return <div className={cn("overflow-hidden rounded-xl border bg-card", depth === 1 && "ml-4", depth > 1 && "ml-8")}>
    <div className="flex items-center">
      {expandable ? <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-11 flex-1 items-center gap-2 px-3 py-2.5 text-left text-sm font-semibold"><Icon className="h-4 w-4 shrink-0 text-muted-foreground" />{a.name}</button> : <p className="flex-1 px-3 py-2.5 text-sm font-semibold">{a.name}</p>}
      {onOnly && <Button variant="ghost" size="sm" onClick={onOnly} aria-label={`Show only ${a.name}`} className="mr-1 min-h-11 shrink-0 text-xs font-normal text-primary">Show only</Button>}
    </div>
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t px-3 py-2.5 text-xs">
      {vals.map(v => <div key={v.label} className="flex items-baseline justify-between gap-2"><dt className="text-muted-foreground">{v.label}</dt><dd className={cn("font-semibold tabular-nums", v.n ? v.tone : "text-muted-foreground")}>{v.n === undefined ? (failed ? "—" : "…") : fmt(v.n)}</dd></div>)}
      {view === "seeker" && <div className="col-span-2 flex items-baseline justify-between gap-2"><dt className="text-muted-foreground">Field completion</dt><dd><FieldCell fc={a.c?.seekers.fields} /></dd></div>}
    </dl>
    {children}
  </div>;
}
function SeekerRow({ r }: { r: ScopedSeekerRow }) {
  return <tr className="border-t hover:bg-muted/30">
    <td className="px-3 py-2.5"><span className="font-mono text-xs break-all text-muted-foreground">{r.id}</span></td>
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
          {["Seeker", "Signal", "Applied", "Accepted", "Rejected", "Pending", "Services", "Source", "Profile"].map((h, i) => <th key={h} scope="col" className={cn("px-3 py-2 font-medium whitespace-nowrap", i >= 2 && i <= 7 ? "text-right" : "text-left")}>{h}</th>)}
        </tr></thead>
        <tbody>{rows.map(r => <SeekerRow key={r.id} r={r} />)}{children}</tbody>
      </table>
    </div>
  </div>;
}
/** V1 periods use IST calendar boundaries; current periods remain open-ended. */
function timeRange(key: Exclude<Filters["time"], "custom">, now: number): { from: string | null; to: string | null } {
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
const PERIODS: [Filters["time"], string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["this_week", "This week"], ["last_week", "Last week"], ["last_15_days", "Last 15 days"], ["this_month", "This month"], ["last_month", "Last month"], ["all", "All time"], ["custom", "Custom dates"]];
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
  return <FieldBars caption={`what to chase · ${fmt(fc.total)}`} items={items} full={full} />;
}
const PFIELDS: { key: "role" | "pay" | "positions" | "experience" | "education"; label: string }[] = [
  { key: "role", label: "Job role" }, { key: "pay", label: "Pay" }, { key: "positions", label: "Positions" },
  { key: "experience", label: "Experience" }, { key: "education", label: "Education" },
];
function ProviderFieldPanel({ pf, loc, full }: { pf: ProviderFieldCompletion; loc?: { total: number; located: number }; full?: boolean }) {
  const items = PFIELDS.map(f => ({ label: f.label, pct: pf.total ? Math.round((pf[f.key] as number) / pf.total * 100) : 0 }));
  if (loc?.total) items.push({ label: "Location", pct: Math.round(loc.located / loc.total * 100) });
  return <FieldBars caption={`postings to complete · ${fmt(pf.total)}`} items={items} full={full} />;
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
            <div className="rounded-xl border bg-muted/20 px-3 py-2.5">
              <div className="flex items-center justify-between text-[11px]"><span className="text-muted-foreground">Signups over time</span><span className="font-semibold text-emerald-600 dark:text-emerald-400">▲ {fmt(qr.brought7d)} last 7d · {fmt(qr.brought30d)} last 30d</span></div>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground"><span>{qrDate(qr.firstSignup)}</span><span className="h-1.5 flex-1 rounded-full bg-gradient-to-r from-muted to-emerald-500/50" /><span>{qrDate(qr.lastSignup)}</span></div>
            </div>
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
                  <div className="text-xs font-bold tabular-nums">{fmt(r.brought)}</div>
                  <div className={cn("text-[10px] tabular-nums", r.brought30d > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>{r.brought30d > 0 ? `▲ ${fmt(r.brought30d)}` : "—"}</div>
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
  const q = useQuery({ queryKey: ["scoped-seekers", instance, coordId, from ?? "", to ?? "", source ?? ""], queryFn: () => fn({ data: { instance, coordinatorId: coordId, from, to, source } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
  const qrFn = useServerFn(fetchCoordinatorQrs);
  const qrq = useQuery({ queryKey: ["coord-qrs", instance, coordId], queryFn: () => qrFn({ data: { instance, coordinatorId: coordId } }), staleTime: 5 * 60_000 });
  if (q.isPending) return <tr className="border-t bg-muted/20"><td colSpan={COLS.seeker} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading seekers…</td></tr>;
  if (q.isError) return <tr className="border-t bg-muted/20"><td colSpan={COLS.seeker} className="px-3 py-3 text-xs text-muted-foreground">Couldn't load seekers. <Button variant="link" size="sm" onClick={() => void q.refetch()}>Retry</Button></td></tr>;
  const rows = q.data.rows.filter(r => passes(r, filters));
  return <tr className="border-t"><td colSpan={COLS.seeker} className="p-0">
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
      {!rows.length && <tr className="border-t"><td colSpan={9} className="px-3 py-3 text-xs text-muted-foreground">No seekers match.</td></tr>}
      {q.data.capped && <tr className="border-t"><td colSpan={9} className="px-3 py-2 text-xs text-muted-foreground">Showing first 1,000 profiles.</td></tr>}
    </SeekerTable>
  </td></tr>;
}
function AggRow({ a, depth, open, onToggle, view, expandable = true, onOnly }: { a: Agg; depth: number; open: boolean; onToggle: () => void; view: View; expandable?: boolean; onOnly?: () => void }) {
  const Icon = open ? ChevronDown : ChevronRight;
  return <tr className="border-t hover:bg-muted/30">
    <td className="sticky left-0 z-10 min-w-[12rem] bg-card px-3 py-2.5" style={{ paddingLeft: 12 + depth * 24 }}>
      {!expandable ? <span className="font-semibold">{a.name}</span> : <Button variant="ghost" onClick={onToggle} className="h-auto justify-start gap-1.5 whitespace-normal p-0 text-left font-semibold hover:bg-transparent" aria-expanded={open}><Icon className="h-4 w-4 shrink-0 text-muted-foreground" />{a.name}</Button>}
      {onOnly && <Button variant="link" onClick={onOnly} aria-label={`Show only ${a.name}`} className="ml-2 h-auto p-0 text-xs font-normal">Show only</Button>}
    </td>
    {view === "provider" ? <ProviderCells c={a.c} /> : <AggCells c={a.c} />}
  </tr>;
}

/** Plain-language meaning of every number on the page, shown on hover. */
const HELP = {
  seekers: "Unique job seekers who signed up in the selected period, by any route: bot call, QR scan, bulk upload or self sign-up.",
  people: "Seekers who joined in this period and made at least one profile, live or draft. Each person counted once. Live = published, Draft = started but not published yet.",
  live: "Live = the seeker's job profile is published. Employers can see it and the seeker can be matched to jobs. It is about the profile, not about students. Counts people, not profiles.",
  draft: "Seekers who started a profile but have not published any yet, so employers cannot see them.",
  applied: "Seekers from the first step who applied to at least one job, at any time.",
  applyRate: "Applied ÷ Seekers in the same row.",
  fields: "Of the live profiles, the share that have each field filled: job role, location, experience, age, education. Low numbers show what to ask seekers for.",
  New: "Live seekers who joined in the last 7 days.",
  Active: "Live seekers who joined more than 7 days ago and applied to a job in the last 30 days.",
  "At Risk": "Live seekers who joined more than 7 days ago and last applied 30 to 90 days ago.",
  Inactive: "Live seekers who joined more than 7 days ago and have not applied in the last 90 days, or never.",
  location: "Live profiles still on the default location, so matching by area will not work well. The same profiles as Loc % in the table.",
  completeness: "Average share of the 5 key fields (job role, location, experience, age, education) filled on live profiles. The same fields as the Field completion column.",
  providers: "MSMEs (shops, small businesses, companies) who signed up in the selected period. Each business is counted once.",
  providerActive: "New MSMEs from this period with at least one live job posting right now.",
  providerInactive: "New MSMEs from this period with no live job posting yet. With a live job + No live job yet = New MSMEs.",
  providerPosts: "Job postings that are live right now from the new MSMEs of this period.",
  employerOpenings: "People wanted on the live postings of the new MSMEs from this period. One posting can ask for several people.",
  msmes: "MSMEs with at least one live job posting right now, whenever they joined. Each business is counted once.",
  periodMsmes: "MSMEs with at least one live job posting created in the selected period. Each business is counted once.",
  livePostings: "Job postings that are published right now and visible to seekers, whatever date they were created.",
  openings: "People wanted across live job postings. One posting can ask for several people.",
  vacancies: "People wanted on live job postings created in the selected period.",
  periodPosts: "Job postings created in the selected period that are live right now.",
} as const;
function Tip({ text }: { text: string }) {
  return <Tooltip><TooltipTrigger asChild><button type="button" aria-label={text} className="inline-flex shrink-0 align-middle text-muted-foreground/70 hover:text-foreground"><Info className="h-3.5 w-3.5" /></button></TooltipTrigger><TooltipContent className="max-w-xs text-xs leading-relaxed">{text}</TooltipContent></Tooltip>;
}
function Group({ span, label }: { span: number; label: string }) {
  return <th scope="colgroup" colSpan={span} className="border-l px-3 pt-2 text-center text-[10px] font-bold uppercase tracking-wider">{label}</th>;
}
function Head({ label, help }: { label: string; help: string }) {
  return <th scope="col" className="px-3 py-2 text-right font-medium tabular-nums"><span className="inline-flex items-center gap-1">{label}<Tip text={help} /></span></th>;
}
type Step = { label: string; value: number | null; help: string; note?: string };
/** Card title: what the card counts, then the period as a bold chip so nobody misreads the window. */
function CardTitle({ label, period }: { label: string; period: string }) {
  return <h2 className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{label}<span className="rounded-md bg-primary/15 px-2 py-0.5 text-sm font-extrabold normal-case tracking-normal text-foreground">{period}</span></h2>;
}
const FUNNEL_TONES = ["bg-primary/20", "bg-primary/15", "bg-primary/10", "bg-primary/[0.06]"];
// Chevron segments on wide screens: every step but the first has a notch on its left, every step but the last a point on its right.
const CHEVRON = "md:[clip-path:polygon(0_0,calc(100%-16px)_0,100%_50%,calc(100%-16px)_100%,0_100%,16px_50%)]";
const CHEVRON_FIRST = "md:[clip-path:polygon(0_0,calc(100%-16px)_0,100%_50%,calc(100%-16px)_100%,0_100%)]";
const CHEVRON_LAST = "md:[clip-path:polygon(0_0,100%_0,100%_100%,0_100%,16px_50%)]";
/** Horizontal funnel, steps left to right; each step says how it follows from the one before. */
function Funnel({ label, period, steps, footnote }: { label: string; period: string; steps: Step[]; footnote?: ReactNode }) {
  const failed = useContext(FailedCtx);
  return <div className="overflow-hidden rounded-xl border bg-card">
    <CardTitle label={label} period={period} />
    <ol className="flex flex-col gap-1 p-3 md:flex-row md:gap-0">
      {steps.map((st, i) => <li key={st.label} className={cn("min-w-0 flex-1 rounded-lg px-4 py-3 md:rounded-none md:py-4", i > 0 && "md:-ml-2 md:pl-8", i < steps.length - 1 && "md:pr-8", FUNNEL_TONES[i] ?? FUNNEL_TONES[FUNNEL_TONES.length - 1], i === 0 ? CHEVRON_FIRST : i === steps.length - 1 ? CHEVRON_LAST : CHEVRON)}>
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">{st.label}<Tip text={st.help} /></div>
        <div className="mt-1 text-3xl font-bold tabular-nums">{st.value === null ? (failed ? "—" : "…") : fmt(st.value)}</div>
        {st.note && <div className="mt-1.5 text-[11px] leading-snug text-muted-foreground tabular-nums">{st.note}</div>}
      </li>)}
    </ol>
    {footnote && <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">{footnote}</p>}
  </div>;
}

const SOURCES = ["all", "voice", "qr", "bulk", "self"] as const;
type Saved = { time: Filters["time"]; custom: { from: string; to: string }; view: View; source: (typeof SOURCES)[number]; area: Area; group: Level | null };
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
    };
  } catch { return {}; }
}

export function UnifiedBluedots({ district, readOnly: _readOnly = false, title = "My Blue Dots", jfcArea = false }: { district: string; readOnly?: boolean; title?: string; /** UP JFC login: the server limits it to Ghaziabad + Noida coordinators. */ jfcArea?: boolean }) {
  const instance = instanceOf(district) ?? "UP";
  const jfcUp = jfcArea && instance === "UP";
  const storeKey = `bluedots_filters_${title}_${district}`;
  const [saved] = useState(() => readSaved(storeKey));
  // The user's own Group by pick; null = the default for the district filter.
  const [group, setGroup] = useState<Level | null>(saved.group ?? null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<Filters>({ time: saved.time ?? "last_15_days", signal: "all", status: "all" });
  const [custom, setCustom] = useState(saved.custom ?? { from: "", to: "" });
  const [area, setAreaState] = useState<Area>(saved.area ?? "all");
  // District rows only make sense across districts: All UP groups by district unless the user picked otherwise
  // (a JFC login sees just Ghaziabad + Noida, so it starts by organisation); one district falls back to Organisation.
  const districtOk = instance === "UP" && area === "all";
  const level: Level = group && (group !== "district" || districtOk) ? group : districtOk && !jfcUp ? "district" : "org";
  // Row ids differ per level and district, so open rows are closed when either changes.
  const setArea = (a: Area) => { setAreaState(a); setOpen(new Set()); };
  const setLevel = (l: Level) => { setGroup(l); setOpen(new Set()); };
  const [view, setView] = useState<View>(saved.view ?? "provider");
  const [source, setSource] = useState<Saved["source"]>(saved.source ?? "all");
  useEffect(() => {
    try { window.sessionStorage.setItem(storeKey, JSON.stringify({ time: filters.time, custom, view, source, area, group } satisfies Saved)); } catch { /* ignore */ }
  }, [storeKey, filters.time, custom, view, source, area, group]);
  const [find, setFind] = useState("");
  const currentIstDate = useCurrentIstDate();
  const scope = useMemo(() => ({ ...(filters.time === "custom" ? customRange(custom.from, custom.to) : timeRange(filters.time, Date.now())), source: view !== "seeker" || source === "all" ? null : source }), [filters.time, custom, source, view, currentIstDate]);
  // Organisation and coordinator names only; every number comes from the one live read below.
  const live = useLiveRollup(instance);
  const extrasFn = useServerFn(fetchDistrictExtras);
  // Set by Refresh only, so that one read skips the server's 2-minute shared table cache.
  const freshNext = useRef(false);
  const extrasQ = useQuery({ queryKey: ["district-extras", instance, scope.from ?? "", scope.to ?? "", scope.source ?? ""], queryFn: () => { const fresh = freshNext.current; freshNext.current = false; return extrasFn({ data: { instance, ...scope, fresh } }); }, placeholderData: (prev, prevQuery) => prevQuery?.queryKey[1] === instance ? prev : undefined, staleTime: 5 * 60_000, retry: 1 });
  const extras = extrasQ.data;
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
  // QR level: one row per QR link of the coordinators in the chosen area, plus everyone who joined without a QR link.
  const qrRows = useMemo((): Agg[] => {
    if (!extras) return [];
    // Every coordinator in the area, shown or not: a QR link whose people were credited elsewhere still gets its row.
    const names = new Map(live.orgs.flatMap(o => o.coordinators.filter(c => inArea(c, o.name))).map(c => [c.id, c.name] as const));
    const shows = (c?: ArmCounts) => hasCounts(c, view, windowed);
    // A QR link with no coordinator has no district, so it shows only under All UP (else its people would be in no row).
    const rows = extras.qrs.filter(q => q.coordinatorId ? names.has(q.coordinatorId) : area === "all").map(q => ({ id: q.id, name: q.coordinatorId ? `${q.title} · ${names.get(q.coordinatorId)}` : q.title, ids: [q.id], c: extras.qrArms[q.id] })).filter(r => shows(r.c)).sort((x, y) => x.name.localeCompare(y.name));
    const none = extras.qrArms[NO_QR];
    return area === "all" && shows(none) ? [...rows, { id: NO_QR, name: "Not from a QR code", ids: [NO_QR], c: none }] : rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inArea reads area and coordDistricts, both listed
  }, [extras, live.orgs, view, windowed, area, coordDistricts]);
  // People and MSMEs with no coordinator organisation: in the "all" total, so they get their own row there.
  const unlinked = extras && area === "all" && hasCounts(extras.arms[UNATTRIBUTED], view, windowed) ? { id: UNATTRIBUTED, name: "Not linked to an organisation", ids: [UNATTRIBUTED], c: extras.arms[UNATTRIBUTED] } : null;
  // Totals add up every coordinator of the organisations in the chosen area, shown or not.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- inArea reads area and coordDistricts, both listed
  const total = useMemo(() => extras ? (area === "all" ? sumArms(Object.values(extras.arms)) : sumArms(live.orgs.flatMap(o => o.coordinators.filter(c => inArea(c, o.name)).map(c => extras.arms[c.id])))) : undefined, [extras, area, live.orgs, coordDistricts]);
  // District choices: the UP districts that have a coordinator here, then Other UP when some have none.
  const areaOptions = useMemo((): [Area, string][] => {
    const found = new Set(live.orgs.flatMap(o => o.coordinators.map(c => districtOfCoord(c, o.name, coordDistricts))));
    return [["all", jfcUp ? "Ghaziabad + Noida" : "All UP"], ...UP_DISTRICT_NAMES.filter(d => found.has(d)).map((d): [Area, string] => [d, d]), ...(found.has(OTHER_UP) ? [[OTHER_UP, "Other UP"] as [Area, string]] : [])];
  }, [live.orgs, coordDistricts, jfcUp]);
  const periodLabel = filters.time === "custom" ? customLabel(custom.from, custom.to) : PERIODS.find(([k]) => k === filters.time)?.[1] ?? "";
  const areaLabel = instance === "UP" ? areaOptions.find(([k]) => k === area)?.[1] ?? area : district;
  const T = total?.seekers, E = total?.employers, P = total?.posts, F = T?.fields;
  const avgComp = F?.total ? Math.round((F.role + F.location + F.experience + F.age + F.education) / (5 * F.total) * 100) : null;

  if (live.loading && !orgs.length) return <LiveState loading retry={live.retry} />;
  if (live.isError || !live.available) return <LiveState loading={false} retry={live.retry} error={live.error} />;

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
  const entries: Entry[] = level === "qr"
    ? qrRows.filter(r => !needle || hit(r.name)).map(r => ({ key: r.id, a: r, depth: 0, openId: r.id, flat: true }))
    : level === "org"
    ? shownOrgs.flatMap((o): Entry[] => o.single && o.coords[0]
      ? [{ key: o.id, a: { ...o, name: `${o.name} · ${o.coords[0].name}` }, depth: 0, openId: o.coords[0].id, drillOf: o.coords[0] }]
      : [{ key: o.id, a: o, depth: 0, openId: o.id }, ...(open.has(o.id) || (!!needle && !hit(o.name)) ? o.coords.map(c => ({ key: c.id, a: c, depth: 1, openId: c.id, drillOf: c })) : [])])
    : level === "district"
    ? byDistrict.flatMap((d): Entry[] => {
      const row: Entry = { key: d.id, a: d, depth: 0, openId: d.id, only: d.key };
      if (!(open.has(d.id) || d.open)) return [row];
      // A one-coordinator organisation is one row, unless the search narrowed a bigger one down to one.
      return [row, ...d.orgs.flatMap((o): Entry[] => o.ids.length === 1 && o.coords[0]
        ? [{ key: o.id, a: { ...o, name: `${o.name} · ${o.coords[0].name}` }, depth: 1, openId: `${d.id}|${o.coords[0].id}`, drillOf: o.coords[0] }]
        : [{ key: o.id, a: o, depth: 1, openId: o.id }, ...(open.has(o.id) || o.open ? o.coords.map(c => ({ key: `${o.id}|${c.id}`, a: c, depth: 2, openId: `${d.id}|${c.id}`, drillOf: c })) : [])])];
    })
    : shownCoords.map(c => ({ key: c.id, a: c, depth: 0, openId: c.id, drillOf: c }));
  if (level !== "qr" && unlinked && (!needle || hit(unlinked.name))) entries.push({ key: UNATTRIBUTED, a: unlinked, depth: 0, openId: UNATTRIBUTED, flat: true });
  // Not while the first read of counts is in flight, when QR rows are still empty.
  const noEntries = entries.length === 0 && !extrasQ.isPending;
  const findLabel = level === "qr" ? "Find a QR code or coordinator" : level === "district" ? "Find a district, organisation or coordinator" : level === "coord" ? "Find a coordinator" : "Find an organisation or coordinator";
  const emptyText = needle ? `Nothing matches “${find.trim()}”.` : `Nothing to show for ${areaLabel} · ${periodLabel}.`;
  const activeCount = Number(!!needle) + Number(filters.time !== "last_15_days" && (filters.time !== "custom" || !!custom.from || !!custom.to)) + Number(view === "seeker" && source !== "all") + Number(area !== "all") ;
  return <TooltipProvider delayDuration={150}><FailedCtx.Provider value={extrasQ.isError}><QrFieldsCtx.Provider value={extras?.qrFields}><section className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-bold sm:text-3xl">{title}</h1><p className="text-sm text-muted-foreground">{areaLabel} · {periodLabel} · {fmt(orgs.length)} organisations</p></div>
      <div className="flex items-center gap-3"><Freshness updatedAt={extrasQ.dataUpdatedAt ? new Date(extrasQ.dataUpdatedAt).toISOString() : null} error={live.refreshError} /><Button variant="outline" size="sm" onClick={() => { live.refresh(); freshNext.current = true; void extrasQ.refetch(); }} disabled={extrasQ.isFetching}><RefreshCw className={cn("mr-2 h-4 w-4", extrasQ.isFetching && "animate-spin")} />Refresh</Button></div>
    </div>

    {/* One toolbar: what to show and for when on top, then where and how to group it. */}
    <div className="divide-y rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
        <Seg value={view} options={[["seeker", "Seekers"], ["provider", "MSMEs"]]} onChange={v => { setView(v); if (v === "provider") setSource("all"); }} size="lg" label="Show seekers or MSMEs" />
        <div className="flex flex-wrap items-center gap-2">
          <FilterMenu label="Period" value={filters.time} options={PERIODS} onValueChange={v => setFilters(f => ({ ...f, time: v }))} size="lg" />
          {filters.time === "custom" && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Input type="date" aria-label="From date" value={custom.from} max={custom.to || undefined} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} className="h-9 w-36 text-xs" />to<Input type="date" aria-label="To date" value={custom.to} min={custom.from || undefined} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} className="h-9 w-36 text-xs" /></span>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
        {instance === "UP" ? <FilterMenu label="District" value={area} options={areaOptions} onValueChange={setArea} /> : <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium"><MapPin className="h-3.5 w-3.5" />{district}</span>}
        <FilterMenu label="Group by" value={level} options={[...(districtOk ? [["district", "District"] as [Level, string]] : []), ["org", "Organisation"], ["coord", "Coordinator"], ["qr", "QR code"]]} onValueChange={setLevel} active={false} />
        {view === "seeker" && <FilterMenu label="Source" value={source} options={[["all", "All"], ["voice", "Bot call"], ["qr", "QR scan"], ["bulk", "Bulk upload"], ["self", "Self sign-up"]]} onValueChange={setSource} />}
        <label className="relative inline-flex w-full items-center sm:w-auto"><Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted-foreground" /><Input value={find} onChange={e => setFind(e.target.value)} placeholder={findLabel} aria-label={findLabel} className="h-9 w-full pl-7 text-xs sm:w-64" /></label>
        <span className="flex-1" />
        {activeCount > 0 && <Button variant="ghost" className="inline-flex h-auto items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs text-muted-foreground hover:border-border hover:bg-transparent hover:text-foreground" onClick={() => { setFilters({ time: "last_15_days", signal: "all", status: "all" }); setCustom({ from: "", to: "" }); setSource("all"); setArea("all"); setFind(""); }}><X className="h-3 w-3" />{activeCount} active · Clear</Button>}
      </div>
    </div>

    <div className={cn("space-y-6", extrasQ.isPlaceholderData && "opacity-60 transition-opacity")}>
    {view === "provider" ? <>
      <Funnel label={`MSME funnel · ${areaLabel}`} period={periodLabel} steps={[
        { label: "New MSMEs", value: E?.joined ?? null, help: HELP.providers, note: "Each business counted once" },
        { label: "Posted a live job", value: E?.withLiveJob ?? null, help: HELP.providerActive, note: E ? `${E.joined ? Math.round(E.withLiveJob / E.joined * 100) : 0}% of new MSMEs · ${fmt(E.joined - E.withLiveJob)} have no live job yet` : undefined },
        { label: "Live postings", value: E?.livePosts ?? null, help: HELP.providerPosts, note: E?.withLiveJob ? `${(E.livePosts / E.withLiveJob).toFixed(1)} per MSME with a live job` : undefined },
        { label: "Live vacancies", value: E?.openings ?? null, help: HELP.employerOpenings, note: E?.livePosts ? `${(E.openings / E.livePosts).toFixed(1)} people wanted per posting` : undefined },
      ]} footnote={E && P && (P.periodMsmes !== E.withLiveJob || P.periodLive !== E.livePosts || P.periodOpenings !== E.openings) ? `Counting MSMEs that joined earlier too, ${fmt(P.periodMsmes)} MSMEs have ${fmt(P.periodLive)} live postings created in this period, with ${fmt(P.periodOpenings)} vacancies.` : undefined} />
    </> : <>
      <Funnel label={`Seeker funnel · ${areaLabel}`} period={periodLabel} steps={[
        { label: "Unique seekers joined", value: T?.signedUp ?? null, help: HELP.seekers, note: "Each person counted once" },
        { label: "Created a profile", value: T?.started ?? null, help: HELP.people, note: T ? `${T.signedUp ? Math.round(T.started / T.signedUp * 100) : 0}% of seekers joined · ${fmt(T.signedUp - T.started)} have no profile yet` : undefined },
        { label: "Live profiles", value: T?.live ?? null, help: HELP.live, note: T ? `${fmt(T.started - T.live)} still in draft (not published)` : undefined },
      ]} footnote={T && F ? <>Live profiles missing location: <strong className="text-foreground">{fmt(F.total - F.location)}</strong> · Average completeness: <strong className="text-foreground">{avgComp === null ? "—" : `${avgComp}%`}</strong> <Tip text={HELP.completeness} /></> : undefined} />
    </>}
    </div>
    {extrasQ.isError && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{extras ? "Couldn't refresh; showing earlier numbers" : "Couldn't load the counts"}{extrasQ.error instanceof Error ? `: ${extrasQ.error.message}` : ""}. Use Refresh to try again.</p>}

    <div className={cn("space-y-2 md:hidden", extrasQ.isFetching && "opacity-60 transition-opacity")}>
      {entries.map(e => <MobileCard key={e.key} a={e.a} depth={e.depth} open={open.has(e.openId)} onToggle={() => toggle(e.openId)} view={view} expandable={!e.flat} onOnly={e.only ? () => setArea(e.only!) : undefined}>
        {e.drillOf && open.has(e.openId) && <div className="overflow-x-auto border-t"><table className="w-full text-sm"><tbody>{drill(e.drillOf)}</tbody></table></div>}
      </MobileCard>)}
      {noEntries && <p className="rounded-xl border bg-card px-3 py-6 text-center text-sm text-muted-foreground">{emptyText}</p>}
    </div>
    <div className={cn("hidden overflow-auto rounded-xl border bg-card md:block", extrasQ.isFetching && "opacity-60 transition-opacity")}>
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          {view === "provider" ? <>
            <tr><th scope="col" rowSpan={2} className="sticky left-0 z-10 bg-muted px-3 py-2 text-left align-bottom font-medium">Name</th><Group span={4} label={`New MSMEs · ${periodLabel}`} /><Group span={3} label={`Jobs posted · ${periodLabel}`} /></tr>
            <tr><Head label="New MSMEs" help={HELP.providers} /><Head label="With a live job" help={HELP.providerActive} /><Head label="No live job yet" help={HELP.providerInactive} /><Head label="Live vacancies" help={HELP.employerOpenings} /><Head label="Unique MSMEs" help={HELP.periodMsmes} /><Head label="Live postings" help={HELP.periodPosts} /><Head label="Live vacancies" help={HELP.vacancies} /></tr>
          </> : <>
            <tr><th scope="col" rowSpan={2} className="sticky left-0 z-10 bg-muted px-3 py-2 text-left align-bottom font-medium">Name</th><Group span={4} label={`Seekers · ${periodLabel}`} /><Group span={2} label="Profile quality (live)" /></tr>
            <tr><Head label="Unique seekers joined" help={HELP.seekers} /><Head label="Profiles created" help={HELP.people} /><Head label="Live" help={HELP.live} /><Head label="Draft" help={HELP.draft} /><Head label="No location" help={HELP.location} /><Head label="Field completion" help={HELP.fields} /></tr>
          </>}
        </thead>
        <tbody>
          {entries.map(e => <Fragment key={e.key}>
            <AggRow a={e.a} depth={e.depth} open={open.has(e.openId)} onToggle={() => toggle(e.openId)} view={view} expandable={!e.flat} onOnly={e.only ? () => setArea(e.only!) : undefined} />
            {e.drillOf && open.has(e.openId) && drill(e.drillOf)}
          </Fragment>)}
          {noEntries && <tr><td colSpan={view === "provider" ? 8 : 7} className="px-3 py-6 text-center text-muted-foreground">{emptyText}</td></tr>}
        </tbody>
      </table>
    </div>
    <p className="text-xs text-muted-foreground">Numbers are live for {areaLabel} · {periodLabel}, and the rows add up to the cards. {level === "qr" ? `QR rows count the people and MSMEs who signed up through each QR link.${area === "all" ? "" : " People who joined without a QR link are in the cards but have no row here."}` : level === "district" ? "Open a district to see its organisations, then their coordinators, QR codes and people." : "Open a row to see its QR codes and people."}{instance === "UP" && area !== "all" ? " People and MSMEs not linked to an organisation have no district, so they count only under All UP." : ""}</p>
  </section></QrFieldsCtx.Provider></FailedCtx.Provider></TooltipProvider>;
}
