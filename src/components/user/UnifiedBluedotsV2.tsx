import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight, LoaderCircle, MapPin, RefreshCw, Sparkles, Users, AlertTriangle, PauseCircle, X, Gauge, Building2, CircleCheck, FileText, Download, Info, Briefcase } from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useLiveRollup, Freshness, LiveState } from "./live-rollup";
import { fetchScopedSeekers, fetchCoordinatorQrs, fetchScopedProviders, type ScopedSeekerRow, type QrRow, type ProviderRow } from "@/lib/scoped-seekers.functions";
import type { RollupStats } from "@/lib/rollup.functions";
import { fetchV2District, type V2District, type V2Qr, type V2Fields, type V2CoordJobs } from "@/lib/bluedots-v2.functions";
import { v2MonthOptions, v2TimeRange, type V2Period } from "@/lib/bluedots-v2.model";
import { coordinatorLabel } from "@/lib/mask-name";

// ---- V2 pilot: shared context + explanations (texts describe the rules used in code) ----
const V2Ctx = createContext<{ d?: V2District; liveOnly: boolean; pilotError: boolean }>({ liveOnly: true, pilotError: false });
const SIGNAL_RULES = "Each seeker gets five checks on their most complete eligible profile: Job role (filled and not “any”), Age, Education, Experience, and Location (a real map pin, not the default). Strong = all 5 pass. Moderate = Job role, Age and Location pass, but Education or Experience is missing. Weak = Job role, Age or Location is missing.";
const FIELD_RULE = "Each bar is the share of eligible profiles with that field, not an average score. Job role must be filled and not “any”; Location must be a real map pin. The denominator follows Count (live or live + draft), Period and Source.";
const OTHER_RULE = "Other = seekers in scope outside Live + Draft: they have no eligible profile, or every profile is paused, retired or has another status. They are excluded from both Count modes and shown only to reconcile the full district total.";
const BROUGHT_TIP = "Brought = everyone who ever registered through this QR link — seekers and providers, all time. It ignores the Period and Source filters. ▲ = registrations in the last 30 days. The coordinator row counts only seekers, follows the Period/Source filters, and also includes people that coordinator added by voice, bulk upload or self sign-up — so the two numbers can differ.";
const REFRESH_TIP = "Refresh re-reads the rollup, pilot totals, drawers and QR codes now. “Updated …” is the Blue Dots pipeline's own sync timestamp. That pipeline syncs on an upstream schedule this app does not control; Refresh cannot make it ingest sooner. The roughly 12-hour staleness comes from that upstream pipeline, not this button.";
function Tip({ children, label = "More info" }: { children: ReactNode; label?: string }) {
  return <TooltipProvider><Tooltip><TooltipTrigger asChild><button type="button" aria-label={label} className="inline-flex shrink-0 text-muted-foreground hover:text-foreground"><Info className="h-3.5 w-3.5" /></button></TooltipTrigger><TooltipContent className="max-w-xs text-xs leading-relaxed">{children}</TooltipContent></Tooltip></TooltipProvider>;
}

type Status = ScopedSeekerRow["status"];
const LIFE: { status: Status; key: keyof RollupStats; desc: string; Icon: typeof Users; c: string; dot: string }[] = [
  { status: "New", key: "new7d", desc: "Joined within the last 7 days, regardless of applications", Icon: Sparkles, c: "text-emerald-600 dark:text-emerald-400", dot: "bg-emerald-500" },
  { status: "Active", key: "active", desc: "Joined 7+ days ago; latest application ≤30 days ago", Icon: Users, c: "text-blue-600 dark:text-blue-400", dot: "bg-blue-500" },
  { status: "At Risk", key: "atRisk", desc: "Joined 7+ days ago; latest application >30 to ≤90 days ago", Icon: AlertTriangle, c: "text-amber-600 dark:text-amber-400", dot: "bg-amber-500" },
  { status: "Inactive", key: "inactive", desc: "Joined 7+ days ago; never applied, or latest application >90 days ago", Icon: PauseCircle, c: "text-rose-600 dark:text-rose-400", dot: "bg-rose-500" },
];
const SIGNAL: Record<ScopedSeekerRow["profileSignal"], string> = {
  Strong: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  Moderate: "border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  Weak: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
};
const SIG: { key: "strong" | "moderate" | "weak"; label: string; dot: string }[] = [
  { key: "strong", label: "Strong", dot: "bg-emerald-500" },
  { key: "moderate", label: "Moderate", dot: "bg-blue-500" },
  { key: "weak", label: "Weak", dot: "bg-amber-500" },
];
const fmt = (n: number) => n.toLocaleString("en-IN");
type Level = "org" | "coord" | "flat" | "qr";
type Agg = { id: string; name: string; s: RollupStats; lp: number; op: number };
type View = "seeker" | "provider";
function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="inline-flex rounded-lg border bg-muted/40 p-0.5" role="group">{options.map(([v, t]) => <Button key={v} variant="ghost" aria-pressed={value === v} onClick={() => onChange(v)} className={cn("h-auto rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-transparent", value === v && "bg-background text-foreground shadow-sm hover:bg-background")}>{t}</Button>)}</div>;
}
function ProviderCells({ s, lp, op }: { s: RollupStats; lp: number; op: number }) {
  const { pilotError } = useContext(V2Ctx);
  return <>
    <td className={cn(td, s.dots ? "" : "text-muted-foreground")}>{fmt(s.dots)}</td>
    <td className={cn(td, s.new7d ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>{fmt(s.new7d)}</td>
    <td className={cn(td, s.active ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground")}>{fmt(s.active)}</td>
    <td className={cn(td, s.inactive ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground")}>{fmt(s.inactive)}</td>
    <td className={cn(td, lp ? "text-violet-400" : "text-muted-foreground")}>{pilotError ? "—" : fmt(lp)}</td>
    <td className={cn(td, op ? "text-violet-400" : "text-muted-foreground")}>{pilotError ? "—" : fmt(op)}</td>
  </>;
}
function ProviderRows({ instance, coordId, from, to }: { instance: string; coordId: string; from: string | null; to: string | null }) {
  const fn = useServerFn(fetchScopedProviders);
  const q = useQuery({ queryKey: ["scoped-providers", instance, coordId, from ?? "", to ?? ""], queryFn: () => fn({ data: { instance, coordinatorId: coordId, from, to } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
  const qrFn = useServerFn(fetchCoordinatorQrs);
  const qrq = useQuery({ queryKey: ["coord-qrs", instance, coordId], queryFn: () => qrFn({ data: { instance, coordinatorId: coordId } }), staleTime: 5 * 60_000 });
  if (q.isPending) return <tr className="border-t bg-muted/20"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading providers…</td></tr>;
  if (q.isError) return <tr className="border-t bg-muted/20"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground">Couldn't load providers. <Button variant="link" size="sm" onClick={() => void q.refetch()}>Retry</Button></td></tr>;
  const rows = q.data.rows;
  const qrReady = !!qrq.data;
  return <tr className="border-t"><td colSpan={7} className="p-0">
    <div className="grid border-t divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
      <ProviderFieldPanel coordId={coordId} full={!qrReady} />
      {qrq.data && <QrPanel qrs={qrq.data} full />}
    </div>
    <ProviderTable rows={rows}>
      {!rows.length && <tr className="border-t"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground">No providers found.</td></tr>}
      {q.data.capped && <tr className="border-t"><td colSpan={7} className="px-3 py-2 text-xs text-muted-foreground">Showing first 1,000 providers.</td></tr>}
    </ProviderTable>
  </td></tr>;
}
type Filters = { time: V2Period; signal: "all" | ScopedSeekerRow["profileSignal"]; status: "all" | Status };

function FilterMenu<T extends string>({ label, value, options, onValueChange, active = value !== "all", selectedText }: { label: string; value: T; options: [T, string][]; onValueChange: (v: T) => void; active?: boolean; selectedText?: string }) {
  const selected = selectedText ?? options.find(([v]) => v === value)?.[1] ?? value;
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
function AggCells({ s }: { s: RollupStats }) {
  const { pilotError } = useContext(V2Ctx);
  const rate = s.dots ? `${(s.applied / s.dots * 100).toFixed(1)}%` : null;
  const t = s.strong + s.moderate + s.weak;
  const split = SIG.map(x => `${x.label} ${fmt(s[x.key])}`).join(" · ");
  return <>
    <td className={td}>{fmt(s.dots)}</td>
    <td className={cn(td, s.live ? "" : "text-muted-foreground")}>{fmt(s.live)}</td>
    <td className={cn(td, s.draft ? "" : "text-muted-foreground")}>{fmt(s.draft)}</td>
    <td className="px-3 py-2.5">
      {pilotError ? <span className="block text-right text-muted-foreground">—</span> : <div className="flex items-center justify-end gap-2">
        <TooltipProvider><Tooltip><TooltipTrigger asChild>
          <span tabIndex={0} aria-label={split} className="flex items-center gap-2">
            <span className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">{t > 0 ? SIG.map(x => `${x.label[0]} ${Math.round(s[x.key] / t * 100)}%`).join(" · ") : "—"}</span>
            <span className="flex h-[9px] w-[96px] shrink-0 overflow-hidden rounded-full bg-muted">
              {t > 0 && SIG.filter(x => s[x.key] > 0).map(x => <span key={x.key} className={cn("h-full shrink-0", x.dot)} style={{ width: `${s[x.key] / t * 100}%` }} />)}
            </span>
          </span>
        </TooltipTrigger><TooltipContent>{split}</TooltipContent></Tooltip></TooltipProvider>
      </div>}
    </td>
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
  </tr>;
}
function SeekerTable({ rows, children }: { rows: ScopedSeekerRow[]; children?: ReactNode }) {
  const subtotal = rows.reduce((s, r) => ({ accepted: s.accepted + r.accepted, rejected: s.rejected + r.rejected, pending: s.pending + r.pending, services: s.services + r.servicesAccepted }), { accepted: 0, rejected: 0, pending: 0, services: 0 });
  return <div className="bg-muted/20">
    <p className="px-3 py-3 text-xs text-muted-foreground">{fmt(rows.length)} profiles (live + draft) · {fmt(subtotal.accepted)} accepted · {fmt(subtotal.rejected)} rejected · {fmt(subtotal.pending)} pending · {fmt(subtotal.services)} services</p>
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label="Seeker application outcomes">
        <thead className="border-t bg-muted/50 text-xs text-muted-foreground"><tr>
          {["Seeker", "Signal", "Applied", "Accepted", "Rejected", "Pending", "Services", "Source"].map((h, i) => <th key={h} scope="col" className={cn("px-3 py-2 font-medium whitespace-nowrap", i >= 2 && i <= 6 ? "text-right" : "text-left")}>{h}</th>) }
        </tr></thead>
        <tbody>{rows.map(r => <SeekerRow key={r.id} r={r} />)}{children}</tbody>
      </table>
    </div>
  </div>;
}
const timeRange = (key: Filters["time"], now: number) => v2TimeRange(key, now);
function passes(r: ScopedSeekerRow, f: Filters) {
  if (f.signal !== "all" && r.profileSignal !== f.signal) return false;
  if (f.status !== "all" && r.status !== f.status) return false;
  return true;
}
const FIELDS: { key: "role" | "location" | "experience" | "age" | "education"; label: string; short: string }[] = [
  { key: "role", label: "Job role", short: "Role" }, { key: "location", label: "Location", short: "Loc" },
  { key: "experience", label: "Experience", short: "Exp" }, { key: "education", label: "Education", short: "Edu" }, { key: "age", label: "Age", short: "Age" },
];
function FieldBars({ caption, items, full, note }: { caption: string; items: { label: string; pct: number; n: number; unavailable?: boolean }[]; full?: boolean; note?: string }) {
  const ordered = items;
  const bar = (p: number) => p < 40 ? "bg-rose-500" : p < 75 ? "bg-amber-500" : "bg-emerald-500";
  const txt = (p: number) => p < 40 ? "text-rose-600 dark:text-rose-400" : p < 75 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400";
  return <div className={cn("px-4 py-3", full && "md:col-span-2")}>
    <div className="mb-2 flex items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Field completion</span><span className="text-[11px] text-muted-foreground/70">{caption}</span></div>
    <div className="space-y-1.5">
      {ordered.map(f => <div key={f.label} className="flex items-center gap-2.5">
        <span className="w-20 shrink-0 text-[11px] text-muted-foreground">{f.label}</span>
        {f.unavailable ? <span className="flex-1 text-[11px] text-muted-foreground">not captured in source data</span> : <><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full rounded-full", bar(f.pct))} style={{ width: `${f.pct}%` }} /></span>
        <span className={cn("w-20 shrink-0 text-right text-[11px] font-semibold tabular-nums", txt(f.pct))}>{f.pct}% · {fmt(f.n)}</span></>}
      </div>)}
    </div>
    {note && <p className="mt-2 text-[10px] text-muted-foreground">{note}</p>}
  </div>;
}
function FieldCompletionPanel({ fc, full }: { fc?: V2Fields; full?: boolean }) {
  const { liveOnly, pilotError } = useContext(V2Ctx);
  if (!fc) return <div className={cn("px-4 py-3", full && "md:col-span-2")}><div className="flex items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Field completion</span><span className="text-xs text-muted-foreground">{pilotError ? "—" : "…"}</span></div></div>;
  const items = FIELDS.map(f => ({ label: f.label, n: fc[f.key], pct: fc.total ? Math.round(fc[f.key] / fc.total * 100) : 0 }));
  return <FieldBars caption={`over ${fmt(fc.total)} ${liveOnly ? "live" : "live + draft"} profiles`} items={items} full={full} />;
}
function ProviderFieldPanel({ full, coordId }: { full?: boolean; coordId: string }) {
  const { d, pilotError } = useContext(V2Ctx);
  const j: V2CoordJobs | undefined = d?.jobs.byCoord[coordId];
  if (!j) return <div className={cn("px-4 py-3", full && "md:col-span-2")}><div className="flex items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Field completion</span><span className="text-xs text-muted-foreground">{pilotError ? "—" : "No live or draft job postings in this scope"}</span></div></div>;
  const pct = (n: number) => j.postings ? Math.round(n / j.postings * 100) : 0;
  const items = [
    { label: "Description", n: 0, pct: 0, unavailable: true },
    { label: "Salary range", n: j.salary, pct: pct(j.salary) },
    { label: "Location", n: j.location, pct: pct(j.location) },
  ];
  return <FieldBars caption={`over ${fmt(j.postings)} live + draft postings in this period`} items={items} full={full} note="Description is not present in the jobs source. Salary range = a min or max salary is set; Location = a real map pin." />;
}
function ProviderRow({ r }: { r: ProviderRow }) {
  return <tr className="border-t hover:bg-muted/30">
    <td className="px-3 py-2.5"><span className="font-mono text-xs break-all text-muted-foreground">{r.id}</span></td>
    <td className="px-3 py-2.5"><span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", SIGNAL[r.signal])}>{r.signal}</span></td>
    <td className={td}>{fmt(r.postings)}</td>
    <td className={cn(td, r.live ? "text-violet-600 dark:text-violet-400" : "text-muted-foreground")}>{fmt(r.live)}</td>
    <td className={cn(td, r.applications ? "" : "text-muted-foreground")}>{fmt(r.applications)}</td>
    <td className={cn("px-3 py-2.5", r.source === "—" && "text-muted-foreground")}>{r.source}</td>
  </tr>;
}
function ProviderTable({ rows, children }: { rows: ProviderRow[]; children?: ReactNode }) {
  const subtotal = rows.reduce((s, r) => ({ postings: s.postings + r.postings, live: s.live + r.live, apps: s.apps + r.applications }), { postings: 0, live: 0, apps: 0 });
  return <div className="bg-muted/20">
    <p className="px-3 py-3 text-xs text-muted-foreground">{fmt(rows.length)} providers · {fmt(subtotal.postings)} postings · {fmt(subtotal.live)} live · {fmt(subtotal.apps)} applications</p>
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label="Provider postings">
        <thead className="border-t bg-muted/50 text-xs text-muted-foreground"><tr>
          {["Provider", "Signal", "Postings", "Live", "Applications", "Source"].map((h, i) => <th key={h} scope="col" className={cn("px-3 py-2 font-medium whitespace-nowrap", i >= 2 && i <= 4 ? "text-right" : "text-left")}>{h}</th>) }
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
  } catch { toast.error("Couldn't download QR codes"); }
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
function qrExtra(d: V2District | undefined, linkId: string) { return d?.qrs.find(q => q.linkId === linkId)?.extra; }
function QrDetailDialog({ qr, onClose }: { qr: QrRow | null; onClose: () => void }) {
  const { d, liveOnly, pilotError } = useContext(V2Ctx);
  const ex = qr ? qrExtra(d, qr.linkId) : undefined;
  const qf = ex ? (liveOnly ? ex.fieldsLive : ex.fieldsAll) : undefined;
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
            <div className="rounded-xl bg-white p-3">{!qr.url ? <div className="flex h-[150px] w-[150px] items-center justify-center text-center text-xs text-muted-foreground">No registration link</div> : img ? <img src={img} alt="QR code" className="h-[150px] w-[150px]" /> : <div className="h-[150px] w-[150px] animate-pulse rounded bg-muted" />}</div>
            <Button variant="outline" size="sm" disabled={!qr.url} className="w-full" onClick={() => downloadQr(qr.url, qr.title)}><Download className="mr-2 h-3.5 w-3.5" />Download PNG</Button>
            <p className="break-all text-center text-[10px] text-muted-foreground">{qr.url || "—"}</p>
          </div>
          <div className="space-y-3">
            <div className="flex items-stretch gap-2">
              <FunnelStage n={qr.brought} label="Brought" sub="via this QR, all time" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qr.liveProfiles} label="Live profile" sub={`${pct(qr.liveProfiles)}% of brought`} tone="text-emerald-600 dark:text-emerald-400" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qr.applied} label="Applied" sub={`${pct(qr.applied)}% of brought`} tone="text-blue-600 dark:text-blue-400" />
            </div>
            <div className="grid gap-2.5">
              <div className="rounded-xl border bg-muted/20 px-3 py-2.5">
                <div className="text-[11px] text-muted-foreground">Who it brought</div>
                <div className="text-sm font-semibold tabular-nums">{fmt(qr.seekers)} seekers · {fmt(qr.providers)} providers</div>
                <div className="mt-1.5 flex gap-1"><span className="h-1.5 rounded-full bg-blue-500" style={{ flex: qr.seekers || 0.01 }} /><span className="h-1.5 rounded-full bg-violet-500" style={{ flex: qr.providers || 0.01 }} /></div>
              </div>
            </div>
            {pilotError ? <div className="rounded-xl border bg-muted/20 px-3 py-3 text-center text-xs text-muted-foreground">—</div> : ex && <div className="grid grid-cols-3 gap-2 text-center">
              {([["Live", ex.live, "text-emerald-600 dark:text-emerald-400"], ["Draft", ex.draft, "text-amber-600 dark:text-amber-400"], ["Applied", qr.applied, "text-blue-600 dark:text-blue-400"]] as const).map(([l, n, c]) => <div key={l} className="rounded-xl border bg-muted/20 px-2 py-2"><div className={cn("text-base font-bold tabular-nums", c)}>{fmt(n)}</div><div className="text-[10px] text-muted-foreground">{l} {l === "Applied" ? "seekers" : "seekers (by profile), all time"}</div></div>)}
            </div>}
            {qf && <div className="rounded-xl border bg-muted/20"><FieldBars caption={`over ${fmt(qf.total)} ${liveOnly ? "live" : "live + draft"} profiles from this QR`} items={FIELDS.map(f => ({ label: f.label, n: qf[f.key], pct: qf.total ? Math.round(qf[f.key] / qf.total * 100) : 0 }))} /></div>}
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
  const { d, pilotError } = useContext(V2Ctx);
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<QrRow | null>(null);
  const active = qrs.filter(r => r.brought > 0);
  const rest = qrs.filter(r => r.brought === 0);
  const shown: QrRow[] = showAll || active.length === 0 ? qrs : active;
  return <div className={cn("px-4 py-3", full && "md:col-span-2")}>
    <div className="mb-2 flex items-center gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">QR codes</span><span className="text-[11px] text-muted-foreground/70">{qrs.length ? "which brought what · click a row" : "which brought what"}</span><Tip label="What Brought means">{BROUGHT_TIP}</Tip></div>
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
                  {(() => { const ex = qrExtra(d, r.linkId); return <div className="truncate text-[10px] tabular-nums text-muted-foreground">{fmt(r.seekers)} seekers · {fmt(r.providers)} providers{pilotError ? " · — live · — draft" : ex ? ` · ${fmt(ex.live)} live (all time) · ${fmt(ex.draft)} draft (all time)` : ""} · {fmt(r.applied)} applied</div>; })()}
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
  const { d, liveOnly, pilotError } = useContext(V2Ctx);
  const fc = d?.seekers.byCoord[coordId]?.[liveOnly ? "live" : "combined"].fields;
  const qrFn = useServerFn(fetchCoordinatorQrs);
  const qrq = useQuery({ queryKey: ["coord-qrs", instance, coordId], queryFn: () => qrFn({ data: { instance, coordinatorId: coordId } }), staleTime: 5 * 60_000 });
  if (q.isPending) return <tr className="border-t bg-muted/20"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading seekers…</td></tr>;
  if (q.isError) return <tr className="border-t bg-muted/20"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground">Couldn't load seekers. <Button variant="link" size="sm" onClick={() => void q.refetch()}>Retry</Button></td></tr>;
  const rows = q.data.rows.filter(r => passes(r, filters));
  return <tr className="border-t"><td colSpan={7} className="p-0">
    {(() => {
      const hasFc = !!fc || pilotError;
      const qrReady = !!qrq.data;
      if (!hasFc && !qrReady) return null;
      return <div className="grid border-t divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
        {hasFc && <FieldCompletionPanel fc={fc} full={!qrReady} />}
        {qrq.data && <QrPanel qrs={qrq.data} full={!hasFc} />}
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
  return <SeekerTable rows={rows}>
    {loading && <tr className="border-t"><td colSpan={9} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading seekers…</td></tr>}
    {qs.some(q => q.isError) && <tr className="border-t"><td colSpan={9} className="px-3 py-3 text-xs text-muted-foreground">Some coordinators couldn't load.</td></tr>}
    {!loading && !rows.length && <tr className="border-t"><td colSpan={9} className="px-3 py-3 text-xs text-muted-foreground">No seekers match.</td></tr>}
    {qs.some(q => q.data?.capped) && <tr className="border-t"><td colSpan={9} className="px-3 py-2 text-xs text-muted-foreground">Showing first 1,000 profiles per capped coordinator.</td></tr>}
  </SeekerTable>;
}
function ProviderFlatRows({ instance, coords, from, to }: { instance: string; coords: Agg[]; from: string | null; to: string | null }) {
  const fn = useServerFn(fetchScopedProviders);
  const qs = useQueries({ queries: coords.map(c => ({ queryKey: ["scoped-providers", instance, c.id, from ?? "", to ?? ""], queryFn: () => fn({ data: { instance, coordinatorId: c.id, from, to } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 })) });
  const rows = qs.flatMap(q => q.data?.rows ?? []);
  const loading = qs.some(q => q.isPending);
  return <ProviderTable rows={rows}>
    {loading && <tr className="border-t"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading providers…</td></tr>}
    {qs.some(q => q.isError) && <tr className="border-t"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground">Some coordinators couldn't load.</td></tr>}
    {!loading && !rows.length && <tr className="border-t"><td colSpan={7} className="px-3 py-3 text-xs text-muted-foreground">No providers found.</td></tr>}
    {qs.some(q => q.data?.capped) && <tr className="border-t"><td colSpan={7} className="px-3 py-2 text-xs text-muted-foreground">Showing first 1,000 providers per capped coordinator.</td></tr>}
  </ProviderTable>;
}
function downloadBlob(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
}
async function prepareQrZip(qrs: V2Qr[]) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const used = new Set<string>();
  for (const q of qrs) {
    if (!q.url) continue;
    const data = await QRCode.toDataURL(q.url, { width: 640, margin: 2, errorCorrectionLevel: "M" });
    const base = q.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "qr";
    let name = base;
    let i = 1;
    while (used.has(name)) name = `${base}-${++i}`;
    used.add(name);
    zip.file(`${name}.png`, data.split(",")[1] ?? "", { base64: true });
  }
  return zip.generateAsync({ type: "blob", compression: "STORE" });
}
function QrFlatTable({ orgOf }: { orgOf: Map<string, { org: string; coord: string }> }) {
  const { d, liveOnly, pilotError } = useContext(V2Ctx);
  const [selected, setSelected] = useState<QrRow | null>(null);
  const [zipping, setZipping] = useState(false);
  const [zipBlob, setZipBlob] = useState<Blob | null>(null);
  useEffect(() => setZipBlob(null), [d]);
  if (!d) return pilotError ? <p className="px-3 py-6 text-center text-xs text-muted-foreground">—</p> : <p className="px-3 py-6 text-xs text-muted-foreground"><LoaderCircle className="mr-2 inline h-3.5 w-3.5 animate-spin" />Loading QR codes…</p>;
  const qrs = d.qrs;
  const heads = ["QR", "Organisation", "Coordinator", "Location", "Created / event", "Status", "Brought", "Seekers", "Providers", "Live (all time)", "Applied", "Field completion", ""];
  return <div className="bg-muted/20">
    <div className="flex flex-wrap items-center gap-2 px-3 py-3 text-xs text-muted-foreground">
      <span>{fmt(qrs.length)} QR codes · {fmt(qrs.reduce((n, q) => n + q.brought, 0))} brought (all time)</span><Tip label="What Brought means">{BROUGHT_TIP}</Tip>
      <span className="flex-1" />
      {zipBlob ? <Button variant="outline" size="sm" onClick={() => downloadBlob(zipBlob, "blue-dots-qr-codes.zip")}><Download className="mr-2 h-3.5 w-3.5" />Download ZIP</Button> : <Button variant="outline" size="sm" disabled={zipping || !qrs.some(q => q.url)} onClick={async () => { setZipping(true); try { setZipBlob(await prepareQrZip(qrs)); } catch { toast.error("Couldn't prepare QR codes"); } finally { setZipping(false); } }}>{zipping ? <LoaderCircle className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-2 h-3.5 w-3.5" />}Prepare QR ZIP</Button>}
      {(d.qrsCapped || d.qrsFailed) && <span className="text-amber-600 dark:text-amber-400">Showing loaded QRs only{d.qrsCapped ? " (2,000 cap)" : ""}; some coordinator QR reads failed or exceeded the cap.</span>}
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label="All QR codes">
        <thead className="border-t bg-muted/50 text-xs text-muted-foreground"><tr>{heads.map((h, i) => <th key={i} scope="col" className={cn("px-3 py-2 font-medium whitespace-nowrap", i >= 6 && i <= 11 ? "text-right" : "text-left")}>{h}{h === "Field completion" && <span className="ml-1 font-normal">({liveOnly ? "live" : "live + draft"} · all time)</span>}</th>)}</tr></thead>
        <tbody>
          {qrs.map(q => { const o = orgOf.get(q.coordinatorId); const fields = liveOnly ? q.extra.fieldsLive : q.extra.fieldsAll; return <tr key={`${q.coordinatorId}-${q.linkId}`} className="border-t hover:bg-muted/30">
            <td className="px-3 py-2.5"><button type="button" className="text-left text-xs font-medium hover:underline" onClick={() => setSelected(q)}>{q.title}</button></td>
            <td className="px-3 py-2.5 text-xs">{o?.org ?? "—"}</td>
            <td className="px-3 py-2.5 text-xs">{o?.coord ?? coordinatorLabel(q.coordinatorId, d.names[q.coordinatorId])}</td>
            <td className="px-3 py-2.5 text-xs text-muted-foreground">{q.location || "—"}</td>
            <td className="px-3 py-2.5 whitespace-nowrap text-xs text-muted-foreground">{qrDate(q.createdAt)}{q.eventDate ? ` / ${qrDate(q.eventDate)}` : ""}</td>
            <td className="px-3 py-2.5 text-xs">{q.status}</td>
            <td className={td}>{fmt(q.brought)}{q.brought30d > 0 && <span className="ml-1 text-[10px] text-emerald-600 dark:text-emerald-400">▲{fmt(q.brought30d)}</span>}</td>
            <td className={td}>{fmt(q.seekers)}</td><td className={td}>{fmt(q.providers)}</td>
            <td className={td}>{fmt(q.extra.live)}</td><td className={td}>{fmt(q.applied)}</td>
            <td className="px-3 py-2.5 text-right"><span className="inline-flex flex-wrap justify-end gap-x-2 gap-y-0.5 text-[10px] tabular-nums text-muted-foreground">{FIELDS.map(f => <span key={f.key} title={f.label}>{f.short} {fields.total ? Math.round(fields[f.key] / fields.total * 100) : 0}%</span>)}</span></td>
            <td className="px-3 py-2.5"><Button variant="outline" size="icon" disabled={!q.url} title="Download QR" className="h-7 w-7" onClick={() => downloadQr(q.url, q.title)}><Download className="h-3.5 w-3.5" /></Button></td>
          </tr>; })}
          {!qrs.length && <tr className="border-t"><td colSpan={13} className="px-3 py-3 text-xs text-muted-foreground">No QR codes in this district yet.</td></tr>}
        </tbody>
      </table>
    </div>
    <QrDetailDialog qr={selected} onClose={() => setSelected(null)} />
  </div>;
}
function AggRow({ a, depth, open, onToggle, view }: { a: Agg; depth: number; open: boolean; onToggle: () => void; view: View }) {
  const Icon = open ? ChevronDown : ChevronRight;
  return <tr className="border-t hover:bg-muted/30">
    <td className="px-3 py-2.5" style={{ paddingLeft: 12 + depth * 24 }}>
      <Button variant="ghost" onClick={onToggle} className="h-auto justify-start gap-1.5 whitespace-normal p-0 text-left font-semibold hover:bg-transparent" aria-expanded={open}><Icon className="h-4 w-4 shrink-0 text-muted-foreground" />{a.name}</Button>
    </td>
    {view === "provider" ? <ProviderCells s={a.s} lp={a.lp} op={a.op} /> : <AggCells s={a.s} />}
  </tr>;
}

export function UnifiedBluedotsV2({ district, readOnly: _readOnly = false }: { district: string; readOnly?: boolean }) {
  const instance = /dharwad|hubli|karnataka|^ka$/i.test(district) ? "KA" : "UP";
  const [level, setLevel] = useState<Level>("org");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<Filters>({ time: "all", signal: "all", status: "all" });
  const [view, setView] = useState<View>("seeker");
  const [source, setSource] = useState<"all" | "voice" | "qr" | "bulk" | "self">("all");
  const [count, setCount] = useState<"live" | "all">("live");
  const [refreshTick, setRefreshTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const qc = useQueryClient();
  const v2Fn = useServerFn(fetchV2District);
  const scope = useMemo(() => {
    void refreshTick;
    return { ...timeRange(filters.time, Date.now()), source: view === "seeker" && source !== "all" ? source : null };
  }, [filters.time, source, view, refreshTick]);
  const monthOptions = useMemo(() => { void refreshTick; return v2MonthOptions(Date.now()); }, [refreshTick]);
  const v2 = useQuery({ queryKey: ["bluedots-v2-district", instance, scope], queryFn: () => v2Fn({ data: { instance, ...scope } }), placeholderData: keepPreviousData, staleTime: 5 * 60_000 });
  const d = v2.isError ? undefined : v2.data;
  const live = useLiveRollup(instance, undefined, undefined, scope);
  const windowed = filters.time !== "all" || (view === "seeker" && source !== "all");
  const toggle = (id: string) => setOpen(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const liveOrgs = useMemo(() => {
    const signals = (stats: RollupStats, ids: string[]) => {
      if (view === "provider" || !d) return stats;
      const selected = ids.map(id => d.seekers.byCoord[id]?.[count === "live" ? "live" : "combined"].stats);
      return { ...stats, strong: selected.reduce((n, s) => n + (s?.strong ?? 0), 0), moderate: selected.reduce((n, s) => n + (s?.moderate ?? 0), 0), weak: selected.reduce((n, s) => n + (s?.weak ?? 0), 0) };
    };
    const hide = windowed || view === "provider"; return live.orgs.map(o => ({ id: o.id, name: o.name, s: view === "provider" ? o.providers : signals(o.seekers, o.coordinators.map(c => c.id)), lp: 0, coords: o.coordinators.map(c => ({ id: c.id, name: coordinatorLabel(c.id, d?.names[c.id] ?? null), s: view === "provider" ? c.providers : signals(c.seekers, [c.id]), lp: view === "provider" ? d?.jobs.byCoord[c.id]?.listings ?? 0 : c.livePostings, op: d?.jobs.byCoord[c.id]?.openings ?? 0 })).filter(c => !hide || c.s.dots > 0) })).filter(o => !hide || o.s.dots > 0).map(o => {
    const seen = new Map<string, number>(); for (const c of o.coords) seen.set(c.name, (seen.get(c.name) ?? 0) + 1);
    const coords = o.coords.map(c => (seen.get(c.name) ?? 0) > 1 && !c.name.startsWith("Coordinator ·") ? { ...c, name: `${c.name} · ${c.id.slice(-4)}` } : c);
    return { ...o, coords, lp: coords.reduce((n, c) => n + c.lp, 0), op: coords.reduce((n, c) => n + c.op, 0) };
  }); }, [live.orgs, windowed, view, d, count]);
  const orgOf = useMemo(() => { const m = new Map<string, { org: string; coord: string }>(); for (const o of live.orgs) for (const c of o.coordinators) m.set(c.id, { org: o.name, coord: coordinatorLabel(c.id, d?.names[c.id] ?? null) }); return m; }, [live.orgs, d]);
  const liveSeekerOrgs = useMemo(() => live.orgs.map(o => o.seekers).filter(s => !windowed || s.dots > 0), [live.orgs, windowed]);
  const lastSeekerOrgs = useRef<RollupStats[]>([]);
  useEffect(() => { if (liveSeekerOrgs.length) lastSeekerOrgs.current = liveSeekerOrgs; }, [liveSeekerOrgs]);
  const seekerOrgs = liveSeekerOrgs.length ? liveSeekerOrgs : live.loading ? lastSeekerOrgs.current : [];
  const lastOrgs = useRef<typeof liveOrgs>([]);
  useEffect(() => { if (liveOrgs.length) lastOrgs.current = liveOrgs; }, [liveOrgs]);
  const orgs = liveOrgs.length ? liveOrgs : live.loading ? lastOrgs.current : [];
  const coords = useMemo(() => orgs.flatMap(o => o.coords), [orgs]);
  const totals = useMemo(() => seekerOrgs.reduce((t, s) => ({ new7d: t.new7d + s.new7d, active: t.active + s.active, atRisk: t.atRisk + s.atRisk, inactive: t.inactive + s.inactive, dots: t.dots + s.dots, applied: t.applied + s.applied, strong: t.strong + s.strong, moderate: t.moderate + s.moderate, weak: t.weak + s.weak, live: t.live + s.live, draft: t.draft + s.draft, compSum: t.compSum + s.compSum, compUsers: t.compUsers + s.compUsers, below60: t.below60 + s.below60 }), { new7d: 0, active: 0, atRisk: 0, inactive: 0, dots: 0, applied: 0, strong: 0, moderate: 0, weak: 0, live: 0, draft: 0, compSum: 0, compUsers: 0, below60: 0 } as RollupStats), [seekerOrgs]);
  const orgCount = seekerOrgs.length;
  const providerTotals = useMemo(() => orgs.reduce((t, o) => ({ dots: t.dots + o.s.dots, new7d: t.new7d + o.s.new7d, active: t.active + o.s.active, inactive: t.inactive + o.s.inactive, lp: t.lp + o.lp, op: t.op + o.op }), { dots: 0, new7d: 0, active: 0, inactive: 0, lp: 0, op: 0 }), [orgs]);
  const liveOnly = count === "live";
  const mode = liveOnly ? "live" : "combined";
  const modeStats = d?.seekers.totals[mode].stats;
  const modeFields = d?.seekers.totals[mode].fields;
  const v2Live = d?.seekers.totals.live.stats.dots;
  const v2Combined = d?.seekers.totals.combined.stats.dots;
  const v2Draft = v2Live !== undefined && v2Combined !== undefined ? v2Combined - v2Live : undefined;
  const other = v2Combined === undefined ? null : totals.dots - v2Combined;
  const lifeSum = modeStats ? modeStats.new7d + modeStats.active + modeStats.atRisk + modeStats.inactive : null;
  const refreshAll = async () => {
    setRefreshing(true);
    setRefreshTick(t => t + 1);
    try {
      await Promise.all([
        live.refetch(),
        ...["bluedots-v2-district", "scoped-seekers", "scoped-providers", "field-completion", "provider-fields", "coord-qrs"].map(k => qc.invalidateQueries({ queryKey: [k] })),
      ]);
    } finally { setRefreshing(false); }
  };
  const card = (label: string, value: ReactNode, sub: ReactNode, Icon: typeof Users, c: string, tip?: ReactNode) => <div className="rounded-xl border bg-card p-5">
    <div className="flex items-center gap-2 text-muted-foreground"><Icon className={cn("h-4 w-4", c)} /><span className="text-sm font-medium">{label}</span>{tip && <Tip label={`About ${label}`}>{tip}</Tip>}</div>
    <div className={cn("mt-3 text-3xl font-bold tabular-nums", c)}>{value}</div>
    <div className="mt-1 text-xs text-muted-foreground">{sub}</div>
  </div>;

  if (live.loading && !orgs.length) return <LiveState loading retry={live.retry} />;
  if (live.isError && !orgs.length) return <LiveState loading={false} retry={live.retry} />;
  if (!live.loading && !live.available && !orgs.length) return <LiveState loading={false} retry={live.retry} />;

  const activeCount = Number(filters.time !== "all") + Number(view === "seeker" && source !== "all") + Number(view === "seeker" && filters.signal !== "all") + Number(view === "seeker" && filters.status !== "all");
  const selectedMonth = filters.time.startsWith("month:") ? filters.time : "all";
  const selectedMonthLabel = monthOptions.find(o => o.value === selectedMonth)?.label;
  const th = "px-3 py-2 font-medium text-right";
  return <section className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-bold">My Blue Dots</h1><p className="text-sm text-muted-foreground">Organisations, coordinators and seekers in one view.</p></div>
      <div className="flex items-center gap-3"><Freshness updatedAt={live.updatedAt} error={live.refreshError} /><Tip label="How refresh works">{REFRESH_TIP}</Tip><Button variant="outline" size="sm" onClick={() => void refreshAll()} disabled={refreshing || live.refreshing}><RefreshCw className={cn("mr-2 h-4 w-4", (refreshing || live.refreshing) && "animate-spin")} />{refreshing ? "Refreshing…" : "Refresh"}</Button></div>
    </div>

    {v2.isError && <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2 text-xs"><span>Some pilot figures couldn't load</span><Button variant="outline" size="sm" onClick={() => void v2.refetch()}>Retry</Button></div>}
    {live.isError && orgs.length > 0 && <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2 text-xs"><span>Refresh failed, showing earlier data</span><Button variant="outline" size="sm" onClick={live.retry}>Retry</Button></div>}
    {live.loading && orgs.length > 0 && <p role="status" className="text-xs text-muted-foreground">Loading more…</p>}

    {view === "provider" ? (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {card("Providers", fmt(providerTotals.dots), "In this scope", Users, "text-violet-600 dark:text-violet-400")}
        {card("New", fmt(providerTotals.new7d), "Joined within the last 7 days", Sparkles, "text-emerald-600 dark:text-emerald-400")}
        {card("Active", fmt(providerTotals.active), "Has a live job posting", CircleCheck, "text-blue-600 dark:text-blue-400")}
        {card("Inactive", fmt(providerTotals.inactive), "No live postings", PauseCircle, "text-rose-600 dark:text-rose-400")}
        {card("Listings", v2.isError ? "—" : d ? fmt(providerTotals.lp) : "…", "Live job postings in this period (count)", FileText, "text-amber-600 dark:text-amber-400")}
        {card("Openings", v2.isError ? "—" : d ? fmt(providerTotals.op) : "…", "Vacancies across live postings in this period", Briefcase, "text-amber-600 dark:text-amber-400", "Sum of the “positions” on every live posting by these providers in the selected Period. Listings counts postings; one posting can have many openings.")}
        {card("Organisations", fmt(orgs.length), "In this scope", Building2, "text-indigo-600 dark:text-indigo-400")}
      </div>
    ) : (<div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {card("Live Blue Dots", v2Live === undefined ? (v2.isError ? "—" : "…") : fmt(v2Live), "Seekers with ≥1 published profile · confirmed via form or bot", Users, "text-emerald-600 dark:text-emerald-400", "Live = seekers with at least one published profile, confirmed via the form or bot. Aggregator/bulk uploads that remain unconfirmed are Draft and are never counted here. This headline stays Live when Count changes.")}
        {card("Total jobs", v2.isError ? "—" : d ? <span>{fmt(d.jobs.listings)}<span className="ml-2 text-base font-semibold text-muted-foreground">listings</span></span> : "…", v2.isError ? "—" : d ? <span>{fmt(d.jobs.openings)} openings (vacancies) on live postings · selected period</span> : "Loading…", Briefcase, "text-violet-600 dark:text-violet-400", "Listings = live job postings in the selected Period. Openings = sum of positions on those postings. Source filters apply to seekers, not jobs.")}
        {card("Draft (secondary)", v2Draft === undefined ? (v2.isError ? "—" : "…") : fmt(v2Draft), "Seekers with draft but no live profile · not yet confirmed", FileText, "text-amber-600 dark:text-amber-400")}
        {card("Organisations", fmt(orgCount), "In this scope", Building2, "text-indigo-600 dark:text-indigo-400")}
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {LIFE.map(l => <Fragment key={l.status}>{card(l.status, v2.isError ? "—" : modeStats ? fmt(modeStats[l.key as "new7d" | "active" | "atRisk" | "inactive"]) : "…", <>{l.desc}<br /><span className="text-muted-foreground/70">{liveOnly ? "live seekers" : "live + draft seekers"}</span></>, l.Icon, l.c, `${l.desc}. Counted over ${liveOnly ? "live" : "live + draft"} seekers in the selected Period and Source. New is evaluated first, then Active, At Risk and Inactive, so each seeker appears once.`)}</Fragment>)}
        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center gap-2 text-muted-foreground"><Gauge className="h-4 w-4 text-cyan-600 dark:text-cyan-400" /><span className="text-sm font-medium">Profile fields</span><Tip label="About profile field completion">{FIELD_RULE}</Tip></div>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">{FIELDS.map(f => <div key={f.key} className="flex items-center justify-between gap-2"><span className="text-muted-foreground">{f.label}</span><span className="font-semibold tabular-nums">{modeFields ? `${modeFields.total ? Math.round(modeFields[f.key] / modeFields.total * 100) : 0}%` : v2.isError ? "—" : "…"}</span></div>)}</div>
          <div className="mt-2 text-xs text-muted-foreground">Share of {liveOnly ? "live" : "live + draft"} profiles with each field</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border bg-card px-4 py-2.5 text-xs text-muted-foreground tabular-nums">
        <span className="font-semibold text-foreground">All seekers {fmt(totals.dots)}</span><span>=</span>
        <span>Live {v2Live === undefined ? "—" : fmt(v2Live)}</span><span>+</span><span>Draft {v2Draft === undefined ? "—" : fmt(v2Draft)}</span><span>+</span>
        <span className="inline-flex items-center gap-1">Other: paused/retired/no eligible profile {other === null ? "—" : fmt(other)}<Tip label="What Other means">{OTHER_RULE}</Tip></span>
        <span className="mx-2 h-4 w-px bg-border" />
        <span>New + Active + At Risk + Inactive = {v2.isError ? "—" : lifeSum === null ? "…" : fmt(lifeSum)} ({liveOnly ? "live" : "live + draft"} = {modeStats ? fmt(modeStats.dots) : "…"})</span>
      </div>
    </div>)}

    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2.5">
      <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-blue-500" />Scope</span>
      <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium"><MapPin className="h-3.5 w-3.5" />{district}</span>
      <Seg value={view} options={[["seeker", "Seekers"], ["provider", "Providers"]]} onChange={setView} />
      <FilterMenu label="Level" value={level} options={[["org", "Organisation"], ["coord", "Coordinator"], ["flat", view === "provider" ? "Providers (flat)" : "Seekers (flat)"], ["qr", "QR codes (flat)"]]} onValueChange={setLevel} active={false} />
      <Tip label="What Level means">Organisation and Coordinator show hierarchical totals with expandable rows. Seekers/Providers (flat) lists participants across coordinators. QR codes (flat) lists every loaded registration QR for either view.</Tip>
      {view === "seeker" && <FilterMenu label="Count" value={count} options={[["live", "Live only"], ["all", "Live + Draft"]]} onValueChange={setCount} active={false} />}
      {view === "seeker" && <FilterMenu label="Source" value={source} options={[["all", "All"], ["voice", "Voice"], ["qr", "QR"], ["bulk", "Bulk"], ["self", "Self"]]} onValueChange={setSource} />}
      <FilterMenu label="Period" value={filters.time} selectedText={selectedMonthLabel} options={[["all", "All time"], ["today", "Today"], ["yesterday", "Yesterday"], ["this_week", "This week"], ["last_week", "Last week"], ["this_month", "This month"], ["last_month", "Last month"]]} onValueChange={v => setFilters(f => ({ ...f, time: v }))} />
      <FilterMenu label="Month" value={selectedMonth} options={[["all", "Choose…"], ...monthOptions.map(o => [o.value, o.label] as [V2Period, string])]} onValueChange={v => setFilters(f => ({ ...f, time: v === "all" ? "all" : v }))} active={selectedMonth !== "all"} />
      <Tip label="Period timezone">Today, weeks and months use India Standard Time (IST). Weeks start Monday. Month choices are complete calendar months; current periods include rows up to the read time.</Tip>
      <span className="mx-1 h-5 w-px bg-border" />
      <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-slate-400/60" />Refine</span>
      <span className="text-[11px] text-muted-foreground">apply to the seeker list only</span>
      {view === "seeker" && <FilterMenu label="Signal" value={filters.signal} options={[["all", "All"], ["Strong", "Strong"], ["Moderate", "Moderate"], ["Weak", "Weak"]]} onValueChange={v => setFilters(f => ({ ...f, signal: v }))} />}
      {view === "seeker" && <Tip label="What Strong, Moderate and Weak mean">{SIGNAL_RULES}</Tip>}
      {view === "seeker" && <FilterMenu label="Status" value={filters.status} options={[["all", "All"], ["New", "New"], ["Active", "Active"], ["At Risk", "At Risk"], ["Inactive", "Inactive"]]} onValueChange={v => setFilters(f => ({ ...f, status: v }))} />}
      <span className="flex-1" />
      {activeCount > 0 && <Button variant="ghost" className="inline-flex h-auto items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs text-muted-foreground hover:border-border hover:bg-transparent hover:text-foreground" onClick={() => { setFilters({ time: "all", signal: "all", status: "all" }); setSource("all"); }}><X className="h-3 w-3" />{activeCount} active · Clear</Button>}
    </div>

    {view === "seeker" && level !== "qr" && <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"><span className="font-medium text-foreground">Profile status ({liveOnly ? "live" : "live + draft"}):</span>{SIG.map(x => <span key={x.key} className="inline-flex items-center gap-1.5"><span className={cn("h-2 w-2 rounded-full", x.dot)} />{x.label[0]} = {x.label}{x.key === "strong" ? " (all 5 fields)" : x.key === "moderate" ? " (role, age, location set)" : " (role, age or location missing)"}</span>)}<Tip label="Signal rules">{SIGNAL_RULES}</Tip></p>}
    <V2Ctx.Provider value={{ d, liveOnly, pilotError: v2.isError }}>
    <div className={cn("overflow-auto rounded-xl border bg-card", (live.fetching || v2.isFetching) && "opacity-60 transition-opacity")}>
      {level === "qr" ? <QrFlatTable orgOf={orgOf} /> : !live.loading && !orgs.length ? <p className="px-3 py-6 text-center text-xs text-muted-foreground">No Blue Dots match this period/source.</p> : level === "flat" ? (view === "provider" ? <ProviderFlatRows instance={instance} coords={coords.filter(c => c.s.dots > 0)} from={scope.from} to={scope.to} /> : <FlatRows instance={instance} coords={coords.filter(c => c.s.dots > 0)} filters={filters} from={scope.from} to={scope.to} source={scope.source} />) : <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          {view === "provider" ? <tr><th scope="col" className="px-3 py-2 text-left font-medium">Name</th>{["Providers", "New", "Active", "Inactive"].map(h => <th key={h} scope="col" className={cn(th, "tabular-nums")}>{h}</th>)}<th scope="col" className={cn(th, "tabular-nums")} title="Live job postings in the selected Period (count)">Listings</th><th scope="col" className={cn(th, "tabular-nums")} title="Sum of positions on live postings in the selected Period">Openings</th></tr> : <tr><th scope="col" className="px-3 py-2 text-left font-medium">Name</th><th scope="col" className={cn(th, "tabular-nums")} title="All seekers in scope (all); not affected by Count">Seekers</th><th scope="col" className={cn(th, "tabular-nums")} title="Live = seekers with ≥1 published profile. Seekers − Live = draft-only + Other (paused, retired or no eligible profile).">Live</th><th scope="col" className={cn(th, "tabular-nums")} title="Seekers with only draft profiles">Draft</th><th scope="col" className={cn(th, "tabular-nums")}><span className="inline-flex items-center gap-1">Profile status<Tip label="Profile status rules">{SIGNAL_RULES} Shares follow Count: one signal per seeker, using their most complete eligible profile; paused/retired profiles are excluded.</Tip></span></th><th scope="col" className={cn(th, "tabular-nums")} title="Seekers with ≥1 application (all); not affected by Count">Applied</th><th scope="col" className={cn(th, "tabular-nums")} title="Seekers with ≥1 application ÷ all seekers (all); not affected by Count">Apply rate</th></tr>}
        </thead>
        <tbody>
          {level === "org" && orgs.map(o => <Fragment key={o.id}>
            <AggRow a={o} depth={0} open={open.has(`o:${o.id}`)} onToggle={() => toggle(`o:${o.id}`)} view={view} />
            {open.has(`o:${o.id}`) && o.coords.map(c => <Fragment key={c.id}>
              <AggRow a={c} depth={1} open={open.has(`c:${c.id}`)} onToggle={() => toggle(`c:${c.id}`)} view={view} />
              {open.has(`c:${c.id}`) && (view === "provider" ? <ProviderRows instance={instance} coordId={c.id} from={scope.from} to={scope.to} /> : <SeekerRows instance={instance} coordId={c.id} filters={filters} from={scope.from} to={scope.to} source={scope.source} />)}
            </Fragment>)}
          </Fragment>)}
          {level === "coord" && coords.map(c => <Fragment key={c.id}>
            <AggRow a={c} depth={0} open={open.has(`c:${c.id}`)} onToggle={() => toggle(`c:${c.id}`)} view={view} />
            {open.has(`c:${c.id}`) && (view === "provider" ? <ProviderRows instance={instance} coordId={c.id} from={scope.from} to={scope.to} /> : <SeekerRows instance={instance} coordId={c.id} filters={filters} from={scope.from} to={scope.to} source={scope.source} />)}
          </Fragment>)}
        </tbody>
      </table>}
    </div>
    </V2Ctx.Provider>
    <p className="text-xs text-muted-foreground">{view === "provider" ? "Aggregate rows show provider counts; drill a coordinator to list its providers." : "Aggregate rows show seeker counts from the district rollup; per-outcome splits appear on seeker rows."}</p>
  </section>;
}
