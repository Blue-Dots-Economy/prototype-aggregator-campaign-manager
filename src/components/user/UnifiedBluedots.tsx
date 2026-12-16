import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight, LoaderCircle, MapPin, RefreshCw, Sparkles, Users, AlertTriangle, PauseCircle, X, Download, Info, Search } from "lucide-react";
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
import { sumArms, type ArmCounts, type ArmSeekers } from "@/lib/district-extras.model";
import { istDateKey, v2TimeRange } from "@/lib/bluedots-v2.model";

const INSTANCE: Record<string, string> = { Ghaziabad: "UP", "Hubli-Dharwad": "KA", GZB: "UP", Dharwad: "KA", Karnataka: "KA", UP: "UP", KA: "KA" };
type Status = ScopedSeekerRow["status"];
const LIFE: { status: Status; key: keyof Omit<ArmSeekers, "signedUp" | "started" | "live" | "applied" | "fields">; desc: string; Icon: typeof Users; c: string; dot: string }[] = [
  { status: "New", key: "new7d", desc: "Joined within the last 7 days", Icon: Sparkles, c: "text-emerald-600 dark:text-emerald-400", dot: "bg-emerald-500" },
  { status: "Active", key: "active", desc: "Applied in the last 30 days", Icon: Users, c: "text-blue-600 dark:text-blue-400", dot: "bg-blue-500" },
  { status: "At Risk", key: "atRisk", desc: "No applications for 30–90 days", Icon: AlertTriangle, c: "text-amber-600 dark:text-amber-400", dot: "bg-amber-500" },
  { status: "Inactive", key: "inactive", desc: "No activity 90+ days", Icon: PauseCircle, c: "text-rose-600 dark:text-rose-400", dot: "bg-rose-500" },
];
const SIGNAL: Record<ScopedSeekerRow["profileSignal"], string> = {
  Strong: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  Moderate: "border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  Weak: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
};
const fmt = (n: number) => n.toLocaleString("en-IN");
type Level = "org" | "coord";
type Agg = { id: string; name: string; ids: string[]; c?: ArmCounts };
type View = "seeker" | "provider";
function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="inline-flex rounded-lg border bg-muted/40 p-0.5" role="group">{options.map(([v, t]) => <Button key={v} variant="ghost" aria-pressed={value === v} onClick={() => onChange(v)} className={cn("h-auto rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-transparent", value === v && "bg-background text-foreground shadow-sm hover:bg-background")}>{t}</Button>)}</div>;
}
function Num({ n, tone = "" }: { n?: number; tone?: string }) {
  return <td className={cn(td, n ? tone : "text-muted-foreground")}>{n === undefined ? "…" : fmt(n)}</td>;
}
function ProviderCells({ c }: { c?: ArmCounts }) {
  const e = c?.employers, p = c?.posts;
  return <>
    <Num n={e?.joined} />
    <Num n={e?.withLiveJob} tone="text-blue-600 dark:text-blue-400" />
    <Num n={e && e.joined - e.withLiveJob} tone="text-rose-600 dark:text-rose-400" />
    <Num n={e?.openings} />
    <Num n={p?.msmes} />
    <Num n={p?.live} tone="text-violet-600 dark:text-violet-400" />
    <Num n={p?.openings} tone="text-emerald-600 dark:text-emerald-400" />
    <Num n={p?.periodMsmes} />
    <Num n={p?.periodLive} />
    <Num n={p?.periodOpenings} />
  </>;
}
function ProviderRows({ instance, coordId }: { instance: string; coordId: string }) {
  const fn = useServerFn(fetchScopedProviders);
  const q = useQuery({ queryKey: ["scoped-providers", instance, coordId], queryFn: () => fn({ data: { instance, coordinatorId: coordId } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
  const pfFn = useServerFn(fetchProviderFieldCompletion);
  const pfq = useQuery({ queryKey: ["provider-fields", instance, coordId], queryFn: () => pfFn({ data: { instance, coordinatorId: coordId } }), staleTime: 5 * 60_000 });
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
      {hasPf && <ProviderFieldPanel pf={pfq.data!} full={!qrReady} />}
      {qrReady && <QrPanel qrs={qrq.data!} full={!hasPf} />}
    </div>}
    <ProviderTable rows={rows}>
      {!rows.length && <tr className="border-t"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground">No MSMEs found.</td></tr>}
      {q.data.capped && <tr className="border-t"><td colSpan={7} className="px-3 py-2 text-xs text-muted-foreground">Showing first 1,000 MSMEs.</td></tr>}
    </ProviderTable>
  </td></tr>;
}
type Filters = { time: "all" | "custom" | "last_15_days" | "today" | "yesterday" | "this_week" | "last_week" | "this_month" | "last_month"; signal: "all" | ScopedSeekerRow["profileSignal"]; status: "all" | Status };

function FilterMenu<T extends string>({ label, value, options, onValueChange, active = value !== "all" }: { label: string; value: T; options: [T, string][]; onValueChange: (v: T) => void; active?: boolean }) {
  const selected = options.find(([v]) => v === value)?.[1] ?? value;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="outline" className={cn("inline-flex h-auto items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-[13px] shadow-none", active && "border-primary/30 bg-primary/10 text-foreground")}>
        <span className={cn("text-xs text-muted-foreground", active && "text-primary/80")}>{label}</span>
        <span>{selected}</span><ChevronDown className="h-3 w-3 opacity-60" />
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
const COLS = { seeker: 13, provider: 11 } as const;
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
  const s = c?.seekers;
  const rate = s?.signedUp ? `${(s.applied / s.signedUp * 100).toFixed(1)}%` : null;
  return <>
    <Num n={s?.signedUp} />
    <Num n={s?.started} />
    <Num n={s?.live} />
    <Num n={s && s.started - s.live} />
    <Num n={s?.new7d} tone="text-emerald-600 dark:text-emerald-400" />
    <Num n={s?.active} tone="text-blue-600 dark:text-blue-400" />
    <Num n={s?.atRisk} tone="text-amber-600 dark:text-amber-400" />
    <Num n={s?.inactive} tone="text-rose-600 dark:text-rose-400" />
    <Num n={s?.applied} />
    <td className="px-3 py-2.5 text-right"><span className={cn("inline-block rounded-full bg-muted/40 px-2 py-0.5 text-xs tabular-nums", rate ? "text-foreground" : "text-muted-foreground")}>{rate ?? "—"}</span></td>
    <Num n={s && s.fields.total - s.fields.location} tone="text-amber-600 dark:text-amber-400" />
    <td className="px-3 py-2.5 text-right"><FieldCell fc={s?.fields} /></td>
  </>;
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
/** Custom period: whole IST days from `from` to `to`, both included. */
function customRange(from: string, to: string): { from: string | null; to: string | null } {
  const start = from ? Date.parse(`${from}T00:00:00+05:30`) : NaN, end = to ? Date.parse(`${to}T00:00:00+05:30`) + 86_400_000 : NaN;
  return { from: Number.isFinite(start) ? new Date(start).toISOString() : null, to: Number.isFinite(end) ? new Date(end).toISOString() : null };
}
const PERIODS: [Filters["time"], string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["this_week", "This week"], ["last_week", "Last week"], ["last_15_days", "Last 15 days"], ["this_month", "This month"], ["last_month", "Last month"], ["all", "All time"], ["custom", "Custom dates"]];
type Area = "all" | "gzb" | "tpa";
// shortcut: the data has no district field on organisations, so Ghaziabad = an organisation or coordinator name with "Ghaziabad"/"GZB"; everything else in UP is UP TPA. Replace with a real field when the registry has one.
const isGzb = (o: { name: string; coordinators: { name: string }[] }) => [o.name, ...o.coordinators.map(c => c.name)].some(n => /ghaziabad|\bgzb\b/i.test(n));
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
function ProviderFieldPanel({ pf, full }: { pf: ProviderFieldCompletion; full?: boolean }) {
  const items = PFIELDS.map(f => ({ label: f.label, pct: pf.total ? Math.round((pf[f.key] as number) / pf.total * 100) : 0 }));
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
    <p className="px-3 py-3 text-xs text-muted-foreground">{fmt(rows.length)} providers · {fmt(subtotal.postings)} postings · {fmt(subtotal.live)} live · {fmt(subtotal.apps)} applications</p>
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label="Provider postings">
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
  const d = new Date(iso); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
function FunnelStage({ n, label, sub, tone }: { n: number; label: string; sub: string; tone?: string }) {
  return <div className="flex-1 rounded-xl border bg-muted/20 px-3 py-2.5">
    <div className={cn("text-xl font-bold leading-none tabular-nums", tone)}>{fmt(n)}</div>
    <div className="mt-1 text-[11px] text-muted-foreground">{label}</div>
    <div className="text-[10px] text-muted-foreground/70">{sub}</div>
  </div>;
}
function QrDetailDialog({ qr, onClose }: { qr: QrRow | null; onClose: () => void }) {
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (qr?.url) QRCode.toDataURL(qr.url, { width: 320, margin: 2, errorCorrectionLevel: "M" }).then(d => { if (alive) setImg(d); }).catch(() => {});
    else setImg(null);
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
            <div className="flex items-stretch gap-2">
              <FunnelStage n={qr.brought} label="Brought" sub="via this QR" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qr.liveProfiles} label="Live profile" sub={`${pct(qr.liveProfiles)}% of brought`} tone="text-emerald-600 dark:text-emerald-400" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qr.applied} label="Applied" sub={`${pct(qr.applied)}% of brought`} tone="text-blue-600 dark:text-blue-400" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border bg-muted/20 px-3 py-2.5">
                <div className="text-[11px] text-muted-foreground">Avg completeness</div>
                <div className="text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">{qr.avgCompleteness === null ? "—" : `${qr.avgCompleteness}%`}</div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-amber-500" style={{ width: `${qr.avgCompleteness ?? 0}%` }} /></div>
              </div>
              <div className="rounded-xl border bg-muted/20 px-3 py-2.5">
                <div className="text-[11px] text-muted-foreground">Who it brought</div>
                <div className="text-sm font-semibold tabular-nums">{fmt(qr.seekers)} seekers · {fmt(qr.providers)} providers</div>
                <div className="mt-1.5 flex gap-1"><span className="h-1.5 rounded-full bg-blue-500" style={{ flex: qr.seekers || 0.01 }} /><span className="h-1.5 rounded-full bg-violet-500" style={{ flex: qr.providers || 0.01 }} /></div>
              </div>
            </div>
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
              <button type="button" onClick={() => setSelected(r)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left transition-colors hover:text-foreground">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium">{r.title}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{[r.location, r.eventDate, r.status !== "live" ? r.status : null].filter(Boolean).join(" · ") || "—"}</div>
                </div>
                <div className="shrink-0 text-right leading-tight">
                  <div className="text-xs font-bold tabular-nums">{fmt(r.brought)}</div>
                  <div className={cn("text-[10px] tabular-nums", r.brought30d > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>{r.brought30d > 0 ? `▲ ${fmt(r.brought30d)}` : "—"}</div>
                </div>
              </button>
              <Button variant="outline" size="icon" disabled={!r.url} title="Download QR" className="h-7 w-7 shrink-0" onClick={() => downloadQr(r.url, r.title)}><Download className="h-3.5 w-3.5" /></Button>
            </div>
          </li>)}
        </ul>
        {rest.length > 0 && active.length > 0 && !showAll && <button type="button" onClick={() => setShowAll(true)} className="mt-1.5 text-[11px] text-muted-foreground hover:text-foreground">Show {rest.length} more</button>}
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
function AggRow({ a, depth, open, onToggle, view }: { a: Agg; depth: number; open: boolean; onToggle: () => void; view: View }) {
  const Icon = open ? ChevronDown : ChevronRight;
  return <tr className="border-t hover:bg-muted/30">
    <td className="px-3 py-2.5" style={{ paddingLeft: 12 + depth * 24 }}>
      <Button variant="ghost" onClick={onToggle} className="h-auto justify-start gap-1.5 whitespace-normal p-0 text-left font-semibold hover:bg-transparent" aria-expanded={open}><Icon className="h-4 w-4 shrink-0 text-muted-foreground" />{a.name}</Button>
    </td>
    {view === "provider" ? <ProviderCells c={a.c} /> : <AggCells c={a.c} />}
  </tr>;
}

/** Plain-language meaning of every number on the page, shown on hover. */
const HELP = {
  seekers: "Job seekers who signed up in the selected period, by any route: bot call, QR scan, bulk upload or self sign-up.",
  people: "Seekers from the first step who made at least one profile, live or draft.",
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
  employerOpenings: "People wanted on the live postings of the new MSMEs from this period. One posting can ask for several people.",
  msmes: "MSMEs with at least one live job posting right now, whenever they joined. Each business is counted once.",
  periodMsmes: "MSMEs with at least one live job posting created in the selected period. Each business is counted once.",
  livePostings: "Job postings that are published right now and visible to seekers, whatever date they were created.",
  openings: "People wanted across live job postings. One posting can ask for several people.",
  vacancies: "People wanted on live job postings created in the selected period.",
  openNow: "Everything live right now, whatever date it was posted.",
  postedPeriod: "Only live job postings created in the selected period.",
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
/** One card, steps left to right; each step shows its share of the first step. */
function Funnel({ title, steps }: { title: string; steps: Step[] }) {
  const base = steps[0]?.value ?? 0;
  return <div className="overflow-hidden rounded-xl border bg-card">
    <h2 className="border-b px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{title}</h2>
    <div className="grid grid-cols-2 gap-px bg-border md:grid-cols-4">
      {steps.map((st, i) => <div key={st.label} className="bg-card p-4">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">{i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" />}{st.label}<Tip text={st.help} /></div>
        <div className="mt-1 text-2xl font-bold tabular-nums">{st.value === null ? "…" : fmt(st.value)}</div>
        <div className="mt-3.5 text-[11px] text-muted-foreground tabular-nums">{st.note ?? (i === 0 ? "Starting point" : base && st.value !== null ? `${Math.round(st.value / base * 100)}% of ${steps[0].label.toLowerCase()}` : "—")}</div>
      </div>)}
    </div>
  </div>;
}
type Fact = { label: string; value: string; help: string; dot?: string };
/** One card of label/value lists, side by side on wide screens. */
/** Jobs: the same three rows for "open now" and "posted in the period", so nothing is repeated. */
function JobsCard({ period, rows, ev }: { period: string; rows: { label: string; help: string; now?: number; period?: number }[]; ev: (n?: number) => string }) {
  return <div className="overflow-hidden rounded-xl border bg-card">
    <table className="w-full text-sm">
      <thead className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground"><tr className="border-b">
        <th scope="col" className="px-4 py-2 text-left">Jobs</th>
        <th scope="col" className="px-4 py-2 text-right"><span className="inline-flex items-center gap-1">Open now · any date<Tip text={HELP.openNow} /></span></th>
        <th scope="col" className="px-4 py-2 text-right"><span className="inline-flex items-center gap-1">Posted · {period}<Tip text={HELP.postedPeriod} /></span></th>
      </tr></thead>
      <tbody className="divide-y">{rows.map(r => <tr key={r.label}>
        <th scope="row" className="px-4 py-2 text-left font-normal text-muted-foreground"><span className="inline-flex items-center gap-1.5">{r.label}<Tip text={r.help} /></span></th>
        <td className="px-4 py-2 text-right font-semibold tabular-nums">{ev(r.now)}</td>
        <td className="px-4 py-2 text-right font-semibold tabular-nums">{ev(r.period)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}
function Facts({ groups }: { groups: { title: string; rows: Fact[] }[] }) {
  return <div className="grid gap-px overflow-hidden rounded-xl border bg-border md:grid-cols-2">
    {groups.map(g => <div key={g.title} className="bg-card px-4 py-3">
      <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{g.title}</h2>
      <dl className="mt-1 divide-y">
        {g.rows.map(r => <div key={r.label} className="flex items-center justify-between gap-3 py-2 text-sm">
          <dt className="flex items-center gap-1.5 text-muted-foreground">{r.dot && <span className={cn("h-2 w-2 rounded-full", r.dot)} />}{r.label}<Tip text={r.help} /></dt>
          <dd className="font-semibold tabular-nums">{r.value}</dd>
        </div>)}
      </dl>
    </div>)}
  </div>;
}

export function UnifiedBluedots({ district, readOnly: _readOnly = false }: { district: string; readOnly?: boolean }) {
  const instance = INSTANCE[district] ?? "UP";
  const [level, setLevel] = useState<Level>("org");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<Filters>({ time: "last_15_days", signal: "all", status: "all" });
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [qr, setQr] = useState("all");
  const [area, setArea] = useState<Area>("all");
  const [view, setView] = useState<View>("provider");
  const [source, setSource] = useState<"all" | "voice" | "qr" | "bulk" | "self">("all");
  const [find, setFind] = useState("");
  const currentIstDate = useCurrentIstDate();
  const scope = useMemo(() => ({ ...(filters.time === "custom" ? customRange(custom.from, custom.to) : timeRange(filters.time, Date.now())), source: source === "all" ? null : source, qr: qr === "all" ? null : qr }), [filters.time, custom, source, qr, currentIstDate]);
  // Organisation and coordinator names only; every number comes from the one live read below.
  const live = useLiveRollup(instance);
  const extrasFn = useServerFn(fetchDistrictExtras);
  const extrasQ = useQuery({ queryKey: ["district-extras", instance, scope.from ?? "", scope.to ?? "", scope.source ?? "", scope.qr ?? ""], queryFn: () => extrasFn({ data: { instance, ...scope } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000, retry: 1 });
  const extras = extrasQ.data;
  const ev = (n?: number) => n !== undefined ? fmt(n) : extrasQ.isError ? "—" : "…";
  const windowed = filters.time !== "all" || source !== "all" || qr !== "all";
  const toggle = (id: string) => setOpen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Rows with nothing to show in this view are hidden; organisation rows add up all their coordinators.
  const liveOrgs = useMemo(() => {
    const sum = (ids: string[]) => extras ? sumArms(ids.map(id => extras.arms[id])) : undefined;
    const shows = (c?: ArmCounts) => !c || (view === "provider" ? c.employers.joined + c.posts.live + c.posts.draft > 0 : !windowed || c.seekers.signedUp > 0);
    return live.orgs.filter(o => area === "all" || isGzb(o) === (area === "gzb")).map(o => {
      const ids = o.coordinators.map(c => c.id);
      return { id: o.id, name: o.name, ids, c: sum(ids), coords: o.coordinators.map(c => ({ id: c.id, name: c.name, ids: [c.id], c: sum([c.id]) })).filter(c => shows(c.c)) };
    }).filter(o => o.coords.length > 0);
  }, [live.orgs, extras, view, windowed, area]);
  const lastOrgs = useRef<typeof liveOrgs>([]);
  useEffect(() => { if (liveOrgs.length) lastOrgs.current = liveOrgs; }, [liveOrgs]);
  const orgs = liveOrgs.length ? liveOrgs : live.loading ? lastOrgs.current : [];
  const coords = useMemo(() => orgs.flatMap(o => o.coords), [orgs]);
  const qrOptions = useMemo((): [string, string][] => {
    const names = new Map(live.orgs.flatMap(o => o.coordinators.map(c => [c.id, c.name] as const)));
    const list = (extras?.qrs ?? []).map(q => [q.id, q.coordinatorId && names.get(q.coordinatorId) ? `${q.title} · ${names.get(q.coordinatorId)}` : q.title] as [string, string]).sort((x, y) => x[1].localeCompare(y[1]));
    return [["all", "All QR codes"], ...list];
  }, [extras?.qrs, live.orgs]);
  // Totals add up every coordinator of the organisations in the chosen area, shown or not.
  const total = useMemo(() => extras ? (area === "all" ? sumArms(Object.values(extras.arms)) : sumArms(live.orgs.filter(o => isGzb(o) === (area === "gzb")).flatMap(o => o.coordinators.map(c => extras.arms[c.id])))) : undefined, [extras, area, live.orgs]);
  const periodLabel = filters.time === "custom" ? (custom.from && custom.to ? `${custom.from} to ${custom.to}` : custom.from ? `from ${custom.from}` : custom.to ? `until ${custom.to}` : "All time") : PERIODS.find(([k]) => k === filters.time)?.[1] ?? "";
  const areaLabel = instance === "UP" ? { all: "All UP", gzb: "Ghaziabad", tpa: "UP TPA" }[area] : district;
  const T = total?.seekers, E = total?.employers, P = total?.posts, F = T?.fields;
  const avgComp = F?.total ? Math.round((F.role + F.location + F.experience + F.age + F.education) / (5 * F.total) * 100) : null;

  if (live.loading && !orgs.length) return <LiveState loading retry={live.retry} />;
  if (live.isError || !live.available) return <LiveState loading={false} retry={live.retry} />;

  const needle = find.trim().toLowerCase();
  const hit = (name: string) => name.toLowerCase().includes(needle);
  const shownOrgs = needle ? orgs.map(o => hit(o.name) ? o : { ...o, coords: o.coords.filter(c => hit(c.name)) }).filter(o => hit(o.name) || o.coords.length) : orgs;
  const shownCoords = needle ? coords.filter(c => hit(c.name)) : coords;
  const activeCount = Number(!!needle) + Number(filters.time !== "last_15_days") + Number(source !== "all") + Number(qr !== "all") + Number(area !== "all") + Number(filters.signal !== "all") + Number(filters.status !== "all");
  return <TooltipProvider delayDuration={150}><section className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-bold">My Blue Dots</h1><p className="text-sm text-muted-foreground">{areaLabel} · {fmt(orgs.length)} organisations in this scope</p></div>
      <div className="flex items-center gap-3"><Freshness updatedAt={extrasQ.dataUpdatedAt ? new Date(extrasQ.dataUpdatedAt).toISOString() : null} error={live.refreshError} /><Button variant="outline" size="sm" onClick={() => { live.refresh(); void extrasQ.refetch(); }} disabled={extrasQ.isFetching}><RefreshCw className={cn("mr-2 h-4 w-4", extrasQ.isFetching && "animate-spin")} />Refresh</Button></div>
    </div>

    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2.5">
      <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-blue-500" />Scope</span>
      {instance === "UP" ? <FilterMenu label="District" value={area} options={[["all", "All UP"], ["gzb", "Ghaziabad"], ["tpa", "UP TPA"]]} onValueChange={setArea} /> : <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium"><MapPin className="h-3.5 w-3.5" />{district}</span>}
      <Seg value={view} options={[["seeker", "Seekers"], ["provider", "MSMEs"]]} onChange={setView} />
      <FilterMenu label="Level" value={level} options={[["org", "Organisation"], ["coord", "Coordinator"]]} onValueChange={setLevel} active={false} />
      {view === "seeker" && <FilterMenu label="Source" value={source} options={[["all", "All"], ["voice", "Bot call"], ["qr", "QR scan"], ["bulk", "Bulk upload"], ["self", "Self sign-up"]]} onValueChange={setSource} />}
      <FilterMenu label="Period" value={filters.time} options={PERIODS} onValueChange={v => setFilters(f => ({ ...f, time: v }))} active={filters.time !== "last_15_days"} />
      {filters.time === "custom" && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Input type="date" aria-label="From date" value={custom.from} max={custom.to || undefined} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} className="h-8 w-36 text-xs" />to<Input type="date" aria-label="To date" value={custom.to} min={custom.from || undefined} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} className="h-8 w-36 text-xs" /></span>}
      {qrOptions.length > 1 && <FilterMenu label="QR" value={qr} options={qrOptions} onValueChange={setQr} />}
      <span className="mx-1 h-5 w-px bg-border" />
      <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-slate-400/60" />Refine</span><Tip text="Profile strength and Status narrow the seeker list you see when you open a coordinator. The numbers above do not change." />
      {view === "seeker" && <FilterMenu label="Profile strength" value={filters.signal} options={[["all", "All"], ["Strong", "Strong"], ["Moderate", "Moderate"], ["Weak", "Weak"]]} onValueChange={v => setFilters(f => ({ ...f, signal: v }))} />}
      {view === "seeker" && <FilterMenu label="Status" value={filters.status} options={[["all", "All"], ["New", "New"], ["Active", "Active"], ["At Risk", "At Risk"], ["Inactive", "Inactive"]]} onValueChange={v => setFilters(f => ({ ...f, status: v }))} />}
      <label className="relative inline-flex items-center"><Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted-foreground" /><Input value={find} onChange={e => setFind(e.target.value)} placeholder="Search by name" aria-label="Find organisation or coordinator" className="h-8 w-56 pl-7 text-xs" /></label>
      <span className="flex-1" />
      {activeCount > 0 && <Button variant="ghost" className="inline-flex h-auto items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs text-muted-foreground hover:border-border hover:bg-transparent hover:text-foreground" onClick={() => { setFilters({ time: "last_15_days", signal: "all", status: "all" }); setCustom({ from: "", to: "" }); setSource("all"); setQr("all"); setArea("all"); setFind(""); }}><X className="h-3 w-3" />{activeCount} active · Clear</Button>}
    </div>

    {view === "provider" ? <>
      <Funnel title={`New MSMEs · ${periodLabel}`} steps={[
        { label: "New MSMEs", value: E?.joined ?? null, help: HELP.providers, note: "Each business counted once" },
        { label: "With a live job", value: E?.withLiveJob ?? null, help: HELP.providerActive, note: E ? `${fmt(E.withLiveJob)} of ${fmt(E.joined)} new MSMEs posted a live job` : undefined },
        { label: "No live job yet", value: E ? E.joined - E.withLiveJob : null, help: HELP.providerInactive, note: E ? `${fmt(E.joined - E.withLiveJob)} of ${fmt(E.joined)} new MSMEs have no live job` : undefined },
        { label: "Live vacancies", value: E?.openings ?? null, help: HELP.employerOpenings, note: E ? `On ${fmt(E.livePosts)} live postings by these MSMEs` : undefined },
      ]} />
      <JobsCard period={periodLabel} rows={[
        { label: "Unique MSMEs", help: HELP.msmes, now: P?.msmes, period: P?.periodMsmes },
        { label: "Live postings", help: HELP.livePostings, now: P?.live, period: P?.periodLive },
        { label: "Live vacancies", help: HELP.openings, now: P?.openings, period: P?.periodOpenings },
      ]} ev={ev} />
    </> : <>
      <Funnel title="Seeker funnel" steps={[
        { label: "Signed up", value: T?.signedUp ?? null, help: HELP.seekers },
        { label: "Started a profile", value: T?.started ?? null, help: HELP.people },
        { label: "Profile live", value: T?.live ?? null, help: HELP.live },
        { label: "Applied to a job", value: T?.applied ?? null, help: HELP.applied },
      ]} />
      <Facts groups={[
        { title: `Activity of the ${T ? fmt(T.live) : "…"} live seekers`, rows: LIFE.map(l => ({ label: l.status, value: ev(T?.[l.key]), help: HELP[l.status], dot: l.dot })) },
        { title: "Needs follow-up", rows: [
          { label: "Draft only", value: ev(T && T.started - T.live), help: HELP.draft },
          { label: "Live profiles missing location", value: ev(F && F.total - F.location), help: HELP.location },
          { label: "Average completeness", value: avgComp === null ? (T ? "—" : ev()) : `${avgComp}%`, help: HELP.completeness },
        ] },
      ]} />
    </>}
    {extrasQ.isError && !extras && <p className="text-xs text-muted-foreground">Couldn't load the counts. Use Refresh to try again.</p>}

    <div className={cn("overflow-auto rounded-xl border bg-card", extrasQ.isFetching && "opacity-60 transition-opacity")}>
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          {view === "provider" ? <>
            <tr><th scope="col" rowSpan={2} className="px-3 py-2 text-left align-bottom font-medium">Name</th><Group span={4} label={`New MSMEs · ${periodLabel}`} /><Group span={3} label="Open now · any date" /><Group span={3} label={`Posted · ${periodLabel}`} /></tr>
            <tr><Head label="New MSMEs" help={HELP.providers} /><Head label="With a live job" help={HELP.providerActive} /><Head label="No live job yet" help={HELP.providerInactive} /><Head label="Live vacancies" help={HELP.employerOpenings} /><Head label="Unique MSMEs" help={HELP.msmes} /><Head label="Live postings" help={HELP.livePostings} /><Head label="Live vacancies" help={HELP.openings} /><Head label="Unique MSMEs" help={HELP.periodMsmes} /><Head label="Live postings" help={HELP.periodPosts} /><Head label="Live vacancies" help={HELP.vacancies} /></tr>
          </> : <>
            <tr><th scope="col" rowSpan={2} className="px-3 py-2 text-left align-bottom font-medium">Name</th><Group span={4} label={`Signed up · ${periodLabel}`} /><Group span={4} label="Activity of live seekers" /><Group span={2} label="Applications" /><Group span={2} label="Profile quality (live)" /></tr>
            <tr><Head label="Seekers" help={HELP.seekers} /><Head label="Started" help={HELP.people} /><Head label="Live" help={HELP.live} /><Head label="Draft" help={HELP.draft} /><Head label="New" help={HELP.New} /><Head label="Active" help={HELP.Active} /><Head label="At risk" help={HELP["At Risk"]} /><Head label="Inactive" help={HELP.Inactive} /><Head label="Applied" help={HELP.applied} /><Head label="Apply rate" help={HELP.applyRate} /><Head label="No location" help={HELP.location} /><Head label="Field completion" help={HELP.fields} /></tr>
          </>}
        </thead>
        <tbody>
          {level === "org" && shownOrgs.map(o => <Fragment key={o.id}>
            <AggRow a={o} depth={0} open={open.has(o.id)} onToggle={() => toggle(o.id)} view={view} />
            {(open.has(o.id) || (!!needle && !hit(o.name))) && o.coords.map(c => <Fragment key={c.id}>
              <AggRow a={c} depth={1} open={open.has(c.id)} onToggle={() => toggle(c.id)} view={view} />
              {open.has(c.id) && (view === "provider" ? <ProviderRows instance={instance} coordId={c.id} /> : <SeekerRows instance={instance} coordId={c.id} filters={filters} from={scope.from} to={scope.to} source={scope.source} fc={c.c?.seekers.fields} />)}
            </Fragment>)}
          </Fragment>)}
          {level === "coord" && shownCoords.map(c => <Fragment key={c.id}>
            <AggRow a={c} depth={0} open={open.has(c.id)} onToggle={() => toggle(c.id)} view={view} />
            {open.has(c.id) && (view === "provider" ? <ProviderRows instance={instance} coordId={c.id} /> : <SeekerRows instance={instance} coordId={c.id} filters={filters} from={scope.from} to={scope.to} source={scope.source} fc={c.c?.seekers.fields} />)}
          </Fragment>)}
        </tbody>
      </table>
    </div>
    <p className="text-xs text-muted-foreground">Every number is read live when you open the page or press Refresh. Organisation rows add up their coordinators, and the funnel and cards add up the rows, so every card number has its column in the table. Open a coordinator row to see its QR codes, what each one brought in, and download them.{qr !== "all" && " The QR filter changes the counts and rows above; the list inside an open coordinator still shows all its people."}</p>
  </section></TooltipProvider>;
}
