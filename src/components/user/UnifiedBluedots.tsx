import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight, LoaderCircle, MapPin, RefreshCw, Sparkles, Users, AlertTriangle, PauseCircle, X, Gauge, CircleCheck, FileText, Download, Send, UserX, Briefcase, Info, Search, ArrowRight } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useLiveRollup, Freshness, LiveState } from "./live-rollup";
import { fetchScopedSeekers, fetchFieldCompletion, fetchCoordinatorQrs, fetchProviderFieldCompletion, fetchScopedProviders, type ScopedSeekerRow, type FieldCompletion, type QrRow, type ProviderFieldCompletion, type ProviderRow, type ScopedProviders } from "@/lib/scoped-seekers.functions";
import type { RollupStats } from "@/lib/rollup.functions";
import { fetchDistrictExtras } from "@/lib/district-extras.functions";
import type { CoordPostings } from "@/lib/district-extras.model";
import { istDateKey, v2TimeRange } from "@/lib/bluedots-v2.model";

const INSTANCE: Record<string, string> = { Ghaziabad: "UP", "Hubli-Dharwad": "KA", GZB: "UP", Dharwad: "KA", Karnataka: "KA", UP: "UP", KA: "KA" };
type Status = ScopedSeekerRow["status"];
const LIFE: { status: Status; key: keyof RollupStats; desc: string; Icon: typeof Users; c: string; dot: string }[] = [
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
type Level = "org" | "coord" | "flat";
type Agg = { id: string; name: string; s: RollupStats; lp: number; ids: string[] };
type View = "seeker" | "provider";
function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="inline-flex rounded-lg border bg-muted/40 p-0.5" role="group">{options.map(([v, t]) => <Button key={v} variant="ghost" aria-pressed={value === v} onClick={() => onChange(v)} className={cn("h-auto rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-transparent", value === v && "bg-background text-foreground shadow-sm hover:bg-background")}>{t}</Button>)}</div>;
}
function ProviderCells({ s, lp, pc }: { s: RollupStats; lp: number; pc?: CoordPostings }) {
  return <>
    <td className={cn(td, s.dots ? "" : "text-muted-foreground")}>{fmt(s.dots)}</td>
    <td className={cn(td, s.new7d ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>{fmt(s.new7d)}</td>
    <td className={cn(td, s.active ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground")}>{fmt(s.active)}</td>
    <td className={cn(td, s.inactive ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground")}>{fmt(s.inactive)}</td>
    <td className={cn(td, (pc?.live ?? lp) ? "text-violet-400" : "text-muted-foreground")}>{fmt(pc?.live ?? lp)}</td>
    <td className={cn(td, pc?.draft ? "" : "text-muted-foreground")}>{pc ? fmt(pc.draft) : "…"}</td>
    <td className={cn(td, pc?.openings ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>{pc ? fmt(pc.openings) : "…"}</td>
  </>;
}
function ProviderRows({ instance, coordId }: { instance: string; coordId: string }) {
  const fn = useServerFn(fetchScopedProviders);
  const q = useQuery({ queryKey: ["scoped-providers", instance, coordId], queryFn: () => fn({ data: { instance, coordinatorId: coordId } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
  const pfFn = useServerFn(fetchProviderFieldCompletion);
  const pfq = useQuery({ queryKey: ["provider-fields", instance, coordId], queryFn: () => pfFn({ data: { instance, coordinatorId: coordId } }), staleTime: 5 * 60_000 });
  const qrFn = useServerFn(fetchCoordinatorQrs);
  const qrq = useQuery({ queryKey: ["coord-qrs", instance, coordId], queryFn: () => qrFn({ data: { instance, coordinatorId: coordId } }), staleTime: 5 * 60_000 });
  if (q.isPending) return <tr className="border-t bg-muted/20"><td colSpan={8} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading providers…</td></tr>;
  if (q.isError) return <tr className="border-t bg-muted/20"><td colSpan={8} className="px-3 py-3 text-xs text-muted-foreground">Couldn't load providers. <Button variant="link" size="sm" onClick={() => void q.refetch()}>Retry</Button></td></tr>;
  const rows = q.data.rows;
  const hasPf = !!pfq.data && pfq.data.total > 0;
  const qrReady = !!qrq.data;
  return <tr className="border-t"><td colSpan={8} className="p-0">
    {pfq.isError && <div className="border-t px-3 py-2 text-xs text-muted-foreground">Couldn't load provider field completion. <Button variant="link" size="sm" onClick={() => void pfq.refetch()}>Retry</Button></div>}
    {qrq.isError && <div className="border-t px-3 py-2 text-xs text-muted-foreground">Couldn't load coordinator QR codes. <Button variant="link" size="sm" onClick={() => void qrq.refetch()}>Retry</Button></div>}
    {(hasPf || qrReady) && <div className="grid border-t divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
      {hasPf && <ProviderFieldPanel pf={pfq.data!} full={!qrReady} />}
      {qrReady && <QrPanel qrs={qrq.data!} full={!hasPf} />}
    </div>}
    <ProviderTable rows={rows}>
      {!rows.length && <tr className="border-t"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground">No providers found.</td></tr>}
      {q.data.capped && <tr className="border-t"><td colSpan={7} className="px-3 py-2 text-xs text-muted-foreground">Showing first 1,000 providers.</td></tr>}
    </ProviderTable>
  </td></tr>;
}
type Filters = { time: "all" | "last_15_days" | "today" | "yesterday" | "this_week" | "last_week" | "this_month" | "last_month"; signal: "all" | ScopedSeekerRow["profileSignal"]; status: "all" | Status };

function FilterMenu<T extends string>({ label, value, options, onValueChange, active = value !== "all" }: { label: string; value: T; options: [T, string][]; onValueChange: (v: T) => void; active?: boolean }) {
  const selected = options.find(([v]) => v === value)?.[1] ?? value;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="outline" className={cn("inline-flex h-auto items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-[13px] shadow-none", active && "border-primary/30 bg-primary/10 text-foreground")}>
        <span className={cn("text-xs text-muted-foreground", active && "text-primary/80")}>{label}</span>
        <span>{selected}</span><ChevronDown className="h-3 w-3 opacity-60" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start">
      <DropdownMenuRadioGroup value={value} onValueChange={v => { const option = options.find(([key]) => key === v); if (option) onValueChange(option[0]); }}>
        {options.map(([v, text]) => <DropdownMenuRadioItem key={v} value={v}>{text}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}
const td = "px-3 py-2.5 text-right tabular-nums";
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
function AggCells({ s, fc }: { s: RollupStats; fc?: FieldCompletion | null }) {
  const rate = s.dots ? `${(s.applied / s.dots * 100).toFixed(1)}%` : null;
  return <>
    <td className={td}>{fmt(s.dots)}</td>
    <td className={cn(td, s.live ? "" : "text-muted-foreground")}>{fmt(s.live)}</td>
    <td className={cn(td, s.draft ? "" : "text-muted-foreground")}>{fmt(s.draft)}</td>
    <td className="px-3 py-2.5 text-right"><FieldCell fc={fc} /></td>
    <td className={cn(td, s.applied ? "" : "text-muted-foreground")} title="Seekers with ≥1 application">{fmt(s.applied)}</td>
    <td className="px-3 py-2.5 text-right"><span className={cn("inline-block rounded-full bg-muted/40 px-2 py-0.5 text-xs tabular-nums", rate ? "text-foreground" : "text-muted-foreground")}>{rate ?? "—"}</span></td>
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
function timeRange(key: Filters["time"], now: number): { from: string | null; to: string | null } {
  // Rolling 15 days, the default agreed in the 14 Dec inbound-campaigns call.
  if (key === "last_15_days") return { from: new Date(now - 15 * 86_400_000).toISOString(), to: null };
  const range = v2TimeRange(key, now);
  return key === "today" || key === "this_week" || key === "this_month" ? { ...range, to: null } : range;
}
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
          {["Provider", "Signal", "Postings", "Live", "Applications", "Source", "Completeness"].map((h, i) => <th key={h} scope="col" className={cn("px-3 py-2 font-medium whitespace-nowrap", i >= 2 && i <= 4 ? "text-right" : "text-left")}>{h}</th>)}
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
function SeekerRows({ instance, coordId, filters, from, to, source }: { instance: string; coordId: string; filters: Filters; from: string | null; to: string | null; source: string | null }) {
  const fn = useServerFn(fetchScopedSeekers);
  const q = useQuery({ queryKey: ["scoped-seekers", instance, coordId, from ?? "", to ?? "", source ?? ""], queryFn: () => fn({ data: { instance, coordinatorId: coordId, from, to, source } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
  const fcFn = useServerFn(fetchFieldCompletion);
  const fcq = useQuery({ queryKey: ["field-completion", instance, coordId, from ?? "", to ?? "", source ?? ""], queryFn: () => fcFn({ data: { instance, coordinatorId: coordId, from, to, source } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
  const qrFn = useServerFn(fetchCoordinatorQrs);
  const qrq = useQuery({ queryKey: ["coord-qrs", instance, coordId], queryFn: () => qrFn({ data: { instance, coordinatorId: coordId } }), staleTime: 5 * 60_000 });
  if (q.isPending) return <tr className="border-t bg-muted/20"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading seekers…</td></tr>;
  if (q.isError) return <tr className="border-t bg-muted/20"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground">Couldn't load seekers. <Button variant="link" size="sm" onClick={() => void q.refetch()}>Retry</Button></td></tr>;
  const rows = q.data.rows.filter(r => passes(r, filters));
  return <tr className="border-t"><td colSpan={7} className="p-0">
    {fcq.isError && <div className="border-t px-3 py-2 text-xs text-muted-foreground">Couldn't load field completion. <Button variant="link" size="sm" onClick={() => void fcq.refetch()}>Retry</Button></div>}
    {qrq.isError && <div className="border-t px-3 py-2 text-xs text-muted-foreground">Couldn't load coordinator QR codes. <Button variant="link" size="sm" onClick={() => void qrq.refetch()}>Retry</Button></div>}
    {(() => {
      const hasFc = !!fcq.data && fcq.data.total > 0;
      const qrReady = !!qrq.data;
      if (!hasFc && !qrReady) return null;
      return <div className="grid border-t divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
        {hasFc && <FieldCompletionPanel fc={fcq.data!} full={!qrReady} />}
        {qrReady && <QrPanel qrs={qrq.data!} full={!hasFc} />}
      </div>;
    })()}
    <SeekerTable rows={rows}>
      {!rows.length && <tr className="border-t"><td colSpan={9} className="px-3 py-3 text-xs text-muted-foreground">No seekers match.</td></tr>}
      {q.data.capped && <tr className="border-t"><td colSpan={9} className="px-3 py-2 text-xs text-muted-foreground">Showing first 1,000 profiles.</td></tr>}
    </SeekerTable>
  </td></tr>;
}
function FlatRows({ instance, coords, filters, from, to, source }: { instance: string; coords: Agg[]; filters: Filters; from: string | null; to: string | null; source: string | null }) {
  const fn = useServerFn(fetchScopedSeekers);
  const qs = useQueries({ queries: coords.map(c => ({ queryKey: ["scoped-seekers", instance, c.id, from ?? "", to ?? "", source ?? ""], queryFn: () => fn({ data: { instance, coordinatorId: c.id, from, to, source } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 })) });
  const rows = qs.flatMap(q => q.data?.rows ?? []).filter(r => passes(r, filters));
  const loading = qs.some(q => q.isPending);
  const hasError = qs.some(q => q.isError);
  return <SeekerTable rows={rows}>
    {loading && <tr className="border-t"><td colSpan={9} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading seekers…</td></tr>}
    {hasError && <tr className="border-t"><td colSpan={9} className="px-3 py-3 text-xs text-muted-foreground">Some coordinators couldn't load. <Button variant="link" size="sm" onClick={() => { for (const q of qs) if (q.isError) void q.refetch(); }}>Retry</Button></td></tr>}
    {!loading && !hasError && !rows.length && <tr className="border-t"><td colSpan={9} className="px-3 py-3 text-xs text-muted-foreground">No seekers match.</td></tr>}
    {qs.some(q => q.data?.capped) && <tr className="border-t"><td colSpan={9} className="px-3 py-2 text-xs text-muted-foreground">Showing first 1,000 profiles per capped coordinator.</td></tr>}
  </SeekerTable>;
}
function AggRow({ a, depth, open, onToggle, view, fc, pc }: { a: Agg; depth: number; open: boolean; onToggle: () => void; view: View; fc?: FieldCompletion | null; pc?: CoordPostings }) {
  const Icon = open ? ChevronDown : ChevronRight;
  return <tr className="border-t hover:bg-muted/30">
    <td className="px-3 py-2.5" style={{ paddingLeft: 12 + depth * 24 }}>
      <Button variant="ghost" onClick={onToggle} className="h-auto justify-start gap-1.5 whitespace-normal p-0 text-left font-semibold hover:bg-transparent" aria-expanded={open}><Icon className="h-4 w-4 shrink-0 text-muted-foreground" />{a.name}</Button>
    </td>
    {view === "provider" ? <ProviderCells s={a.s} lp={a.lp} pc={pc} /> : <AggCells s={a.s} fc={fc} />}
  </tr>;
}

/** Plain-language meaning of every number on the page, shown on hover. */
const HELP = {
  seekers: "Job seekers who signed up in the selected period, by any route: bot call, QR scan, bulk upload or self sign-up.",
  people: "Different people with at least one profile (live or draft). One person can make more than one profile.",
  live: "Live = the seeker's job profile is published. Employers can see it and the seeker can be matched to jobs. It is about the profile, not about students.",
  draft: "The seeker started a profile but has not published it yet, so employers cannot see it.",
  applied: "Seekers who applied to at least one job. A seeker can be live and have applied, so this is not added to Live or Draft.",
  applyRate: "Applied ÷ Seekers in the same row.",
  fields: "Of the live profiles, the share that have each field filled: job role, location, experience, age, education. Low numbers show what to ask seekers for.",
  New: "Live seekers who joined in the last 7 days.",
  Active: "Live seekers who applied to a job in the last 30 days.",
  "At Risk": "Live seekers whose last application was 30 to 90 days ago.",
  Inactive: "Live seekers with no application in the last 90 days.",
  noLive: "Seeker accounts with no published profile yet. Use this as the call list to help them finish.",
  location: "Profiles still on the default location, so job matching by area will not work well for them.",
  completeness: "Average share of profile fields filled, across live and draft profiles.",
  providers: "Employers (shops, MSMEs, companies) who signed up in the selected period.",
  providerNew: "Employers who joined in the last 7 days.",
  providerActive: "Employers with at least one job posting that is live right now.",
  providerInactive: "Employers with no live job posting right now.",
  livePostings: "Job posts that are published right now and visible to seekers, whatever date they were created.",
  draftPostings: "Job posts that are saved but not published, so seekers cannot see them yet.",
  openings: "Number of people wanted across live job posts. One post can ask for several people.",
  vacancies: "Openings on live job posts created in the selected period.",
} as const;
function Tip({ text }: { text: string }) {
  return <Tooltip><TooltipTrigger asChild><button type="button" aria-label={text} className="inline-flex shrink-0 align-middle text-muted-foreground/70 hover:text-foreground"><Info className="h-3.5 w-3.5" /></button></TooltipTrigger><TooltipContent className="max-w-xs text-xs leading-relaxed">{text}</TooltipContent></Tooltip>;
}
function Head({ label, help }: { label: string; help: string }) {
  return <th scope="col" className="px-3 py-2 text-right font-medium tabular-nums"><span className="inline-flex items-center gap-1">{label}<Tip text={help} /></span></th>;
}
type Step = { label: string; value: number | null; help: string };
/** Left-to-right funnel; each step shows its share of the first step. */
function Funnel({ title, steps }: { title: string; steps: Step[] }) {
  const base = steps[0]?.value ?? 0;
  return <div className="space-y-2">
    <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{title}</h2>
    <div className="flex flex-col gap-2 md:flex-row md:items-stretch">
      {steps.map((st, i) => <Fragment key={st.label}>
        {i > 0 && <ArrowRight className="mx-auto h-4 w-4 shrink-0 rotate-90 self-center text-muted-foreground md:rotate-0" />}
        <div className="flex-1 rounded-xl border bg-card p-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">{st.label}<Tip text={st.help} /></div>
          <div className="mt-1 text-xl font-bold tabular-nums">{st.value === null ? "…" : fmt(st.value)}</div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-blue-500" style={{ width: `${base && st.value !== null ? Math.min(100, st.value / base * 100) : 0}%` }} /></div>
          <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">{i === 0 ? "Starting point" : base && st.value !== null ? `${Math.round(st.value / base * 100)}% of ${steps[0].label.toLowerCase()}` : "—"}</div>
        </div>
      </Fragment>)}
    </div>
  </div>;
}
function Stat({ label, value, sub, Icon, c, help }: { label: string; value: string; sub: string; Icon: typeof Users; c: string; help?: string }) {
  return <div className="rounded-xl border bg-card p-4">
    <div className="flex items-center gap-2 text-muted-foreground"><Icon className={cn("h-4 w-4", c)} /><span className="text-sm font-medium">{label}</span>{help && <Tip text={help} />}</div>
    <div className={cn("mt-2 text-2xl font-bold tabular-nums", c)}>{value}</div>
    <div className="mt-1 text-xs text-muted-foreground">{sub}</div>
  </div>;
}
function Group({ title, cols, children }: { title: string; cols: string; children: ReactNode }) {
  return <div className="space-y-2">
    <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{title}</h2>
    <div className={cn("grid grid-cols-2 gap-3", cols)}>{children}</div>
  </div>;
}

export function UnifiedBluedots({ district, readOnly: _readOnly = false }: { district: string; readOnly?: boolean }) {
  const instance = INSTANCE[district] ?? "UP";
  const [level, setLevel] = useState<Level>("org");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<Filters>({ time: "this_week", signal: "all", status: "all" });
  const [view, setView] = useState<View>("provider");
  const [source, setSource] = useState<"all" | "voice" | "qr" | "bulk" | "self">("all");
  const [find, setFind] = useState("");
  const currentIstDate = useCurrentIstDate();
  const scope = useMemo(() => ({ ...timeRange(filters.time, Date.now()), source: source === "all" ? null : source }), [filters.time, source, currentIstDate]);
  const live = useLiveRollup(instance, undefined, undefined, scope);
  const extrasFn = useServerFn(fetchDistrictExtras);
  const extrasQ = useQuery({ queryKey: ["district-extras", instance, scope.from ?? "", scope.to ?? "", scope.source ?? ""], queryFn: () => extrasFn({ data: { instance, ...scope } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000, retry: 1 });
  const extras = extrasQ.data;
  const ev = (n?: number) => extras ? fmt(n ?? 0) : extrasQ.isLoading ? "…" : "—";
  const windowed = filters.time !== "all" || source !== "all";
  const toggle = (id: string) => setOpen(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const liveOrgs = useMemo(() => { const hide = windowed || view === "provider"; return live.orgs.map(o => ({ id: o.id, name: o.name, s: view === "provider" ? o.providers : o.seekers, lp: o.livePostings, ids: o.coordinators.map(c => c.id), coords: o.coordinators.map(c => ({ id: c.id, name: c.name, s: view === "provider" ? c.providers : c.seekers, lp: c.livePostings, ids: [c.id] })).filter(c => !hide || c.s.dots > 0) })).filter(o => !hide || o.s.dots > 0); }, [live.orgs, windowed, view]);
  const liveSeekerOrgs = useMemo(() => live.orgs.map(o => o.seekers).filter(s => !windowed || s.dots > 0), [live.orgs, windowed]);
  const lastSeekerOrgs = useRef<RollupStats[]>([]);
  useEffect(() => { if (liveSeekerOrgs.length) lastSeekerOrgs.current = liveSeekerOrgs; }, [liveSeekerOrgs]);
  const seekerOrgs = liveSeekerOrgs.length ? liveSeekerOrgs : live.loading ? lastSeekerOrgs.current : [];
  const lastOrgs = useRef<typeof liveOrgs>([]);
  useEffect(() => { if (liveOrgs.length) lastOrgs.current = liveOrgs; }, [liveOrgs]);
  const orgs = liveOrgs.length ? liveOrgs : live.loading ? lastOrgs.current : [];
  const coords = useMemo(() => orgs.flatMap(o => o.coords), [orgs]);
  const totals = useMemo(() => seekerOrgs.reduce((t, s) => ({ new7d: t.new7d + s.new7d, active: t.active + s.active, atRisk: t.atRisk + s.atRisk, inactive: t.inactive + s.inactive, dots: t.dots + s.dots, applied: t.applied + s.applied, strong: t.strong + s.strong, moderate: t.moderate + s.moderate, weak: t.weak + s.weak, live: t.live + s.live, draft: t.draft + s.draft, compSum: t.compSum + s.compSum, compUsers: t.compUsers + s.compUsers, below60: t.below60 + s.below60 }), { new7d: 0, active: 0, atRisk: 0, inactive: 0, dots: 0, applied: 0, strong: 0, moderate: 0, weak: 0, live: 0, draft: 0, compSum: 0, compUsers: 0, below60: 0 } as RollupStats), [seekerOrgs]);
  const avgComp = totals.compUsers ? Math.round(totals.compSum / totals.compUsers) : null;
  const orgCount = seekerOrgs.length;
  const fcFn = useServerFn(fetchFieldCompletion);
  const fcQs = useQueries({ queries: coords.map(c => ({ queryKey: ["field-completion", instance, c.id, scope.from ?? "", scope.to ?? "", scope.source ?? ""], queryFn: () => fcFn({ data: { instance, coordinatorId: c.id, from: scope.from, to: scope.to, source: scope.source } }), enabled: view === "seeker" && level !== "flat", placeholderData: keepPreviousData, staleTime: 5 * 60_000, retry: 1 })) });
  // undefined = still loading, null = failed; org rows sum their coordinators.
  const fcById = new Map<string, FieldCompletion | null | undefined>(coords.map((c, i) => [c.id, fcQs[i]?.data ?? (fcQs[i]?.isError ? null : undefined)]));
  const fcOrg = (o: { coords: { id: string }[] }): FieldCompletion | null | undefined => {
    const parts = o.coords.map(c => fcById.get(c.id));
    if (parts.some(p => p === undefined)) return undefined;
    const ok = parts.filter((p): p is FieldCompletion => !!p);
    if (!ok.length) return null;
    return ok.reduce((t, p) => ({ total: t.total + p.total, role: t.role + p.role, location: t.location + p.location, experience: t.experience + p.experience, age: t.age + p.age, education: t.education + p.education }), { total: 0, role: 0, location: 0, experience: 0, age: 0, education: 0 });
  };
  // Postings per arm, counted from the postings table; replaces the rollup figure once loaded.
  const pcFor = (ids: string[]): CoordPostings | undefined => extras ? ids.reduce((t, id) => { const c = extras.byCoord[id]; return c ? { live: t.live + c.live, draft: t.draft + c.draft, openings: t.openings + c.openings } : t; }, { live: 0, draft: 0, openings: 0 }) : undefined;
  const providerTotals = useMemo(() => orgs.reduce((t, o) => ({ dots: t.dots + o.s.dots, new7d: t.new7d + o.s.new7d, active: t.active + o.s.active, inactive: t.inactive + o.s.inactive, lp: t.lp + o.lp }), { dots: 0, new7d: 0, active: 0, inactive: 0, lp: 0 }), [orgs]);

  if (live.loading && !orgs.length) return <LiveState loading retry={live.retry} />;
  if (live.isError || !live.available) return <LiveState loading={false} retry={live.retry} />;

  const needle = find.trim().toLowerCase();
  const hit = (name: string) => name.toLowerCase().includes(needle);
  const shownOrgs = needle ? orgs.map(o => hit(o.name) ? o : { ...o, coords: o.coords.filter(c => hit(c.name)) }).filter(o => hit(o.name) || o.coords.length) : orgs;
  const shownCoords = needle ? coords.filter(c => hit(c.name)) : coords;
  const activeCount = Number(!!needle) + Number(filters.time !== "this_week") + Number(source !== "all") + Number(filters.signal !== "all") + Number(filters.status !== "all");
  return <TooltipProvider delayDuration={150}><section className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-bold">My Blue Dots</h1><p className="text-sm text-muted-foreground">{district} · {fmt(view === "provider" ? orgs.length : orgCount)} organisations in this scope</p></div>
      <div className="flex items-center gap-3"><Freshness updatedAt={live.updatedAt} error={live.refreshError} /><Button variant="outline" size="sm" onClick={() => { live.refresh(); void extrasQ.refetch(); }} disabled={live.refreshing}><RefreshCw className={cn("mr-2 h-4 w-4", live.refreshing && "animate-spin")} />Refresh</Button></div>
    </div>

    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2.5">
      <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-blue-500" />Scope</span>
      <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium"><MapPin className="h-3.5 w-3.5" />{district}</span>
      <Seg value={view} options={[["seeker", "Seekers"], ["provider", "Providers"]]} onChange={setView} />
      <FilterMenu label="Level" value={level} options={[["org", "Organisation"], ["coord", "Coordinator"], ["flat", "Seekers (flat)"]]} onValueChange={setLevel} active={false} />
      {view === "seeker" && <FilterMenu label="Source" value={source} options={[["all", "All"], ["voice", "Bot call"], ["qr", "QR scan"], ["bulk", "Bulk upload"], ["self", "Self sign-up"]]} onValueChange={setSource} />}
      <FilterMenu label="Period" value={filters.time} options={[["today", "Today"], ["yesterday", "Yesterday"], ["this_week", "This week"], ["last_week", "Last week"], ["last_15_days", "Last 15 days"], ["this_month", "This month"], ["last_month", "Last month"], ["all", "All time"]]} onValueChange={v => setFilters(f => ({ ...f, time: v }))} />
      <span className="mx-1 h-5 w-px bg-border" />
      <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-slate-400/60" />Refine</span><Tip text="Profile strength and Status narrow the seeker list you see when you open a coordinator. The tiles above stay district-wide." />
      {view === "seeker" && <FilterMenu label="Profile strength" value={filters.signal} options={[["all", "All"], ["Strong", "Strong"], ["Moderate", "Moderate"], ["Weak", "Weak"]]} onValueChange={v => setFilters(f => ({ ...f, signal: v }))} />}
      {view === "seeker" && <FilterMenu label="Status" value={filters.status} options={[["all", "All"], ["New", "New"], ["Active", "Active"], ["At Risk", "At Risk"], ["Inactive", "Inactive"]]} onValueChange={v => setFilters(f => ({ ...f, status: v }))} />}
      <label className="relative inline-flex items-center"><Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted-foreground" /><Input value={find} onChange={e => setFind(e.target.value)} placeholder="Find organisation or coordinator" aria-label="Find organisation or coordinator" className="h-8 w-56 pl-7 text-xs" /></label>
      <span className="flex-1" />
      {activeCount > 0 && <Button variant="ghost" className="inline-flex h-auto items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs text-muted-foreground hover:border-border hover:bg-transparent hover:text-foreground" onClick={() => { setFilters({ time: "this_week", signal: "all", status: "all" }); setSource("all"); setFind(""); }}><X className="h-3 w-3" />{activeCount} active · Clear</Button>}
    </div>

    {view === "provider" ? <>
      <Funnel title="Employer funnel" steps={[
        { label: "Employers", value: providerTotals.dots, help: HELP.providers },
        { label: "With a live job", value: providerTotals.active, help: HELP.providerActive },
        { label: "Live job posts", value: pcFor(live.orgs.flatMap(o => o.coordinators.map(c => c.id)))?.live ?? null, help: HELP.livePostings },
        { label: "Openings", value: pcFor(live.orgs.flatMap(o => o.coordinators.map(c => c.id)))?.openings ?? null, help: HELP.openings },
      ]} />
      <Group title="Providers and jobs" cols="lg:grid-cols-3">
        <Stat label="Providers" value={fmt(providerTotals.dots)} sub="In this scope" Icon={Users} c="text-violet-600 dark:text-violet-400" help={HELP.providers} />
        <Stat label="New" value={fmt(providerTotals.new7d)} sub="Joined within the last 7 days" Icon={Sparkles} c="text-emerald-600 dark:text-emerald-400" help={HELP.providerNew} />
        <Stat label="Active" value={fmt(providerTotals.active)} sub="Has a live job posting" Icon={CircleCheck} c="text-blue-600 dark:text-blue-400" help={HELP.providerActive} />
        <Stat label="Inactive" value={fmt(providerTotals.inactive)} sub="No live postings" Icon={PauseCircle} c="text-rose-600 dark:text-rose-400" help={HELP.providerInactive} />
        <Stat label="Live postings" value={fmt(pcFor(live.orgs.flatMap(o => o.coordinators.map(c => c.id)))?.live ?? providerTotals.lp)} sub="Open now across providers, any date" Icon={FileText} c="text-amber-600 dark:text-amber-400" help={HELP.livePostings} />
        <Stat label="Vacancies" value={ev(extras?.vacancies)} sub={extras ? `Openings across ${fmt(extras.listings)} live postings created in this period` : "Openings on live postings"} Icon={Briefcase} c="text-emerald-600 dark:text-emerald-400" help={HELP.vacancies} />
      </Group>
    </> : <>
      <Funnel title="Seeker funnel" steps={[
        { label: "Signed up", value: extras ? extras.accounts : null, help: HELP.seekers },
        { label: "Started a profile", value: extras ? extras.people : null, help: HELP.people },
        { label: "Profile live", value: extras ? extras.accounts - extras.noLiveProfile : null, help: HELP.live },
        { label: "Applied to a job", value: totals.applied, help: HELP.applied },
      ]} />
      <Group title="Seekers and profiles" cols="lg:grid-cols-5">
        <Stat label="Seekers" value={fmt(totals.dots)} sub="In this scope" Icon={Users} c="text-foreground" help={HELP.seekers} />
        <Stat label="Unique people" value={ev(extras?.people)} sub={extras ? `${fmt(extras.profiles)} profiles · one person can have several` : "People with a live or draft profile"} Icon={Users} c="text-blue-600 dark:text-blue-400" help={HELP.people} />
        <Stat label="Live" value={fmt(totals.live)} sub="Seekers with a published profile" Icon={CircleCheck} c="text-emerald-600 dark:text-emerald-400" help={HELP.live} />
        <Stat label="Draft" value={fmt(totals.draft)} sub="Only draft, not yet published" Icon={FileText} c="text-amber-600 dark:text-amber-400" help={HELP.draft} />
        <Stat label="Applied" value={fmt(totals.applied)} sub="Applied at least once · an action, not added to Live or Draft" Icon={Send} c="text-violet-600 dark:text-violet-400" help={HELP.applied} />
      </Group>
      <Group title="Activity" cols="lg:grid-cols-4">
        {LIFE.map(l => <Stat key={l.status} label={l.status} value={fmt(totals[l.key])} sub={l.desc} Icon={l.Icon} c={l.c} help={HELP[l.status]} />)}
      </Group>
      <Group title="Needs follow-up" cols="lg:grid-cols-3">
        <Stat label="No live profile" value={ev(extras?.noLiveProfile)} sub={extras ? `Of ${fmt(extras.accounts)} seeker accounts · call list for outbound` : "Seeker accounts without a published profile"} Icon={UserX} c="text-rose-600 dark:text-rose-400" help={HELP.noLive} />
        <Stat label="Missing location" value={ev(extras?.missingLocation)} sub={extras ? `Of ${fmt(extras.profiles)} live or draft profiles` : "Profiles still on the default location"} Icon={MapPin} c="text-amber-600 dark:text-amber-400" help={HELP.location} />
        <Stat label="Average completeness" value={avgComp === null ? "—" : `${avgComp}%`} sub="Participant-weighted" Icon={Gauge} c="text-cyan-600 dark:text-cyan-400" help={HELP.completeness} />
      </Group>
    </>}
    {extrasQ.isError && !extras && <p className="text-xs text-muted-foreground">Couldn't load the district counts (unique people, no live profile, missing location, vacancies). The rest of the page is unaffected; use Refresh to try again.</p>}

    <div className={cn("overflow-auto rounded-xl border bg-card", live.fetching && "opacity-60 transition-opacity")}>
      {level === "flat" ? <FlatRows instance={instance} coords={coords.filter(c => c.s.dots > 0)} filters={filters} from={scope.from} to={scope.to} source={scope.source} /> : <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          {view === "provider" ? <tr><th scope="col" className="px-3 py-2 text-left font-medium">Name</th><Head label="Providers" help={HELP.providers} /><Head label="New" help={HELP.providerNew} /><Head label="Active" help={HELP.providerActive} /><Head label="Inactive" help={HELP.providerInactive} /><Head label="Live postings" help={HELP.livePostings} /><Head label="Draft postings" help={HELP.draftPostings} /><Head label="Openings" help={HELP.openings} /></tr> : <tr><th scope="col" className="px-3 py-2 text-left font-medium">Name</th><Head label="Seekers" help={HELP.seekers} /><Head label="Live" help={HELP.live} /><Head label="Draft" help={HELP.draft} /><Head label="Field completion" help={HELP.fields} /><Head label="Applied" help={HELP.applied} /><Head label="Apply rate" help={HELP.applyRate} /></tr>}
        </thead>
        <tbody>
          {level === "org" && shownOrgs.map(o => <Fragment key={o.id}>
            <AggRow a={o} depth={0} open={open.has(o.id)} onToggle={() => toggle(o.id)} view={view} fc={fcOrg(o)} pc={pcFor(o.ids)} />
            {(open.has(o.id) || (!!needle && !hit(o.name))) && o.coords.map(c => <Fragment key={c.id}>
              <AggRow a={c} depth={1} open={open.has(c.id)} onToggle={() => toggle(c.id)} view={view} fc={fcById.get(c.id)} pc={pcFor(c.ids)} />
              {open.has(c.id) && (view === "provider" ? <ProviderRows instance={instance} coordId={c.id} /> : <SeekerRows instance={instance} coordId={c.id} filters={filters} from={scope.from} to={scope.to} source={scope.source} />)}
            </Fragment>)}
          </Fragment>)}
          {level === "coord" && shownCoords.map(c => <Fragment key={c.id}>
            <AggRow a={c} depth={0} open={open.has(c.id)} onToggle={() => toggle(c.id)} view={view} fc={fcById.get(c.id)} pc={pcFor(c.ids)} />
            {open.has(c.id) && (view === "provider" ? <ProviderRows instance={instance} coordId={c.id} /> : <SeekerRows instance={instance} coordId={c.id} filters={filters} from={scope.from} to={scope.to} source={scope.source} />)}
          </Fragment>)}
        </tbody>
      </table>}
    </div>
    <p className="text-xs text-muted-foreground">{view === "provider" ? "Aggregate rows show provider counts; drill a coordinator to list its providers." : "Aggregate rows show seeker counts from the district rollup; per-outcome splits appear on seeker rows."} Open a coordinator row to see its QR codes, what each one brought in, and download them.</p>
  </section></TooltipProvider>;
}
