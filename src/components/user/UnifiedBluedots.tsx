import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Copy, LoaderCircle, RefreshCw, X, Download, Search, FileDown } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useLiveRollup } from "./live-rollup";
import { fetchCoordinatorQrs, type ScopedSeekerRow, type QrRow } from "@/lib/scoped-seekers.functions";
import { fetchDistrictExtras, type Metric } from "@/lib/district-extras.functions";
import { upDistrictOf, UP_DISTRICT_NAMES, NO_QR, UNATTRIBUTED, sumArms, type ArmCounts, type Coverage, type QrFields } from "@/lib/district-extras.model";
import { istDateKey, v2TimeRange } from "@/lib/bluedots-v2.model";
import { DEFINE, Headline, NumButton, SectionError, Tip, TopJobsCard, ZonesCard, type OpenNumber } from "./BluedotsSections";
import { NumberDrawer, type DrawerSpec } from "./BluedotsDrawer";
import { Checkbox } from "@/components/ui/checkbox";
import { previousWindow, toCsv } from "./bluedots-metrics";
import { instanceOf } from "@/lib/district-instance";
import { fmtDay, fmtWindow } from "@/lib/district-dashboard.model";
import { districtTree } from "./district-tree";

/** One plain sentence on whether every record in the tables is counted somewhere on this page. */
function coverageText(c: Coverage) {
  const lost = [c.orphanPosts && `${fmt(c.orphanPosts)} job post${c.orphanPosts === 1 ? "" : "s"} whose creator isn't registered as an MSME`, c.orphanProfiles && `${fmt(c.orphanProfiles)} ${c.orphanProfiles === 1 ? "person" : "people"} with a profile who aren't registered as a job seeker`].filter(Boolean);
  const moved = c.unlistedSeekers + c.unlistedMsmes ? ` ${fmt(c.unlistedSeekers)} job seekers and ${fmt(c.unlistedMsmes)} MSMEs name a coordinator that isn't in the list; they count under "No coordinator on record".` : "";
  const undated = c.undated ? ` ${fmt(c.undated)} sign-ups have no date, so they count only in All time.` : "";
  return (lost.length ? `Not counted anywhere: ${lost.join("; ")}.` : "Every job seeker, MSME and job post in the tables is counted.") + moved + undated;
}

type Status = ScopedSeekerRow["status"];
const fmt = (n: number) => n.toLocaleString("en-IN");
type Level = "district" | "org" | "coord" | "qr";
type Agg = { id: string; name: string; ids: string[]; c?: ArmCounts };
type View = "seeker" | "provider";
/** True once the counts read has failed: missing numbers then show "—" instead of loading forever. */
const FailedCtx = createContext(false);
/** "Show more details": quality % columns in the table, remembered in this browser. */
const MoreCtx = createContext(false);
function Num({ v, onOpen }: { v: Val; onOpen?: OpenNumber }) {
  const failed = useContext(FailedCtx);
  return <td className={cn(td, v.key && "bg-primary/5 font-semibold", v.n ? v.tone : "text-muted-foreground")}>{v.formula ? <Formula v={v} /> : v.n && v.metric && onOpen ? <NumButton n={v.n} metric={v.metric} title={v.label} onOpen={onOpen} /> : valText(v, failed)}</td>;
}
/** A % you can open: which two counts it divides, and what each one is. */
function Formula({ v }: { v: Val }) {
  const f = v.formula!;
  return <Popover><PopoverTrigger asChild><button type="button" title="How this % is worked out" className="rounded tabular-nums underline decoration-dotted decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{v.n}%</button></PopoverTrigger>
    <PopoverContent align="end" className="w-72 text-left text-xs leading-relaxed">
      <p className="font-semibold">{v.label}</p>
      <p className="mt-1 text-base font-bold tabular-nums">{fmt(f.num)} ÷ {fmt(f.base)} = {v.n}%</p>
      <p className="mt-1"><b className="tabular-nums">{fmt(f.num)}</b> {f.numText}</p>
      <p><b className="tabular-nums">{fmt(f.base)}</b> {f.baseText}</p>
      <p className="mt-1 text-muted-foreground">Rounded to the nearest whole %. Red when under 50%.</p>
    </PopoverContent></Popover>;
}
type Val = { label: string; n?: number; tone?: string; help: string; pct?: boolean; metric?: Metric; dash?: boolean; /** The key column, highlighted like the first card. */ key?: boolean;
  /** For a %: the two counts it is worked out from, and what each one counts. */ formula?: { num: number; base: number; numText: string; baseText: string } };
const valText = (v: Val, failed: boolean) => v.dash ? "–" : v.n === undefined ? (failed ? "—" : "…") : v.pct ? `${v.n}%` : fmt(v.n);
/** A quality share: red under 50%, "–" when there is nothing to divide by. Keeps its two counts so the cell can show the sum. */
const share = (label: string, help: string, n: number | undefined, base: number | undefined, numText: string, baseText: string): Val => base === undefined || n === undefined ? { label, help, pct: true } : !base ? { label, help, dash: true } : { label, help, pct: true, n: Math.round(n / base * 100), tone: n / base < 0.5 ? "text-red-600 dark:text-red-400" : undefined, formula: { num: n, base, numText, baseText } };
/** Whether a flat row (QR or unlinked) has anything to show in this view and period. */
const hasCounts = (c: ArmCounts | undefined, view: View, windowed: boolean) => !!c && (view === "provider" ? (windowed ? c.employers.joined + c.posts.periodLive > 0 : c.employers.joined + c.posts.live + c.posts.draft > 0) : (windowed ? c.seekers.signedUp > 0 : c.seekers.signedUp + c.seekers.live > 0));
// Parth's table: the key number (the same figure as the highlighted card), then the quality share that matters most.
// "Show more details" adds the other counts in flow order (joined, then posts or profiles) and the rest of the shares.
function providerVals(c?: ArmCounts, more = false): Val[] {
  const e = c?.employers, p = c?.posts;
  const of = "of live jobs posted in the period";
  return [
    ...(more ? [
      { label: "MSMEs joined", n: e?.joined, help: DEFINE.joined, metric: "msmes" },
      { label: "With a live job", n: e?.withLiveJob, help: DEFINE.withLiveJob, metric: "withLive" },
      { label: "Job posts", n: p?.periodLive, help: DEFINE.periodLive, metric: "posts" },
    ] satisfies Val[] : []),
    { label: "Vacancies", n: p?.periodOpenings, help: DEFINE.periodOpenings, metric: "vacancies", key: true },
    ...(more ? [
      share("Has full location", `Share ${of} with a real location.`, p?.periodLocated, p?.periodLive, "of them have a real location (not the default one)", "live job posts created in the period"),
      share("Has job role", `Share ${of} with a job role.`, p?.periodRole, p?.periodLive, "of them name a job role", "live job posts created in the period"),
      share("Has no. of vacancies", `Share ${of} saying how many people.`, p?.periodPositions, p?.periodLive, "of them say how many people they need", "live job posts created in the period"),
      share("Has pay", `Share ${of} with pay.`, p?.periodPay, p?.periodLive, "of them give pay", "live job posts created in the period"),
    ] satisfies Val[] : []),
    share("Has minimum schema", `Share ${of}: ${DEFINE.minSchema}`, p?.periodMin, p?.periodLive, "of them have all five: job role, company name, real location, number of openings and pay", "live job posts created in the period"),
  ];
}
function seekerVals(c?: ArmCounts, more = false): Val[] {
  const s = c?.seekers, f = s?.fields;
  const of = "of live profiles of the people who signed up";
  return [
    ...(more ? [
      { label: "Job seekers joined", n: s?.signedUp, help: DEFINE.signedUp, metric: "seekers" },
      { label: "Drafts", n: s && s.started - s.live, help: DEFINE.drafts, metric: "drafts" },
    ] satisfies Val[] : []),
    { label: "Live job seekers", n: s?.live, help: DEFINE.live, metric: "live", key: true },
    ...(more ? [
      { label: "Applied", n: s?.applied, help: DEFINE.applied, metric: "applied" },
      share("Has location", `Share ${of} with a real location.`, f?.location, f?.total, "of them have a real location", "live profiles of the people who joined in the period (one person can have two)"),
      share("Has role wanted", `Share ${of} with a job role.`, f?.role, f?.total, "of them name a job role wanted", "live profiles of the people who joined in the period (one person can have two)"),
      share("Has education", `Share ${of} with education.`, f?.education, f?.total, "of them give education", "live profiles of the people who joined in the period (one person can have two)"),
      share("Has experience", `Share ${of} with experience.`, f?.experience, f?.total, "of them give experience", "live profiles of the people who joined in the period (one person can have two)"),
    ] satisfies Val[] : []),
    share("Usable profile", `Share of live job seekers with a usable profile. ${DEFINE.usable}`, s?.usable, s?.live, "of them have a usable profile (real location plus job role, education or experience)", "live job seekers who joined in the period"),
  ];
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
/** QR row: opens the code itself. The coordinator's QR list is read only when someone asks for it. */
function QrButton({ instance, coordId, linkId, title }: { instance: string; coordId: string; linkId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const fn = useServerFn(fetchCoordinatorQrs);
  const q = useQuery({ queryKey: ["coord-qrs", instance, coordId], queryFn: () => fn({ data: { instance, coordinatorId: coordId } }), enabled: open, staleTime: 5 * 60_000 });
  const qr = q.data?.find(r => r.linkId === linkId) ?? null;
  const missing = open && (q.isError || (!!q.data && !qr));
  return <>
    <Button variant="outline" size="sm" className="h-11 px-2.5 text-xs md:h-7" aria-label={`QR code for ${title}`} title={missing ? "Couldn't load this QR code" : undefined} onClick={() => { setOpen(true); if (q.isError) void q.refetch(); }}>{open && q.isFetching ? <LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : missing ? "Retry" : "QR"}</Button>
    <QrDetailDialog qr={open ? qr : null} onClose={() => setOpen(false)} />
  </>;
}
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

function Head({ label, help, hl }: { label: string; help: string; hl?: boolean }) {
  return <th scope="col" className={cn("px-3 py-2 text-right font-medium tabular-nums", hl && "bg-primary/10 font-bold text-primary")}><span className="inline-flex items-center gap-1">{label}<Tip text={help} /></span></th>;
}

const SOURCES = ["all", "voice", "qr", "bulk", "self"] as const;
type Saved = { time: Filters["time"]; custom: { from: string; to: string }; view: View; source: (typeof SOURCES)[number]; area: Area; group: Level | null; leave: { big: boolean; jobstack: boolean } };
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
const levelWord = (l: Level) => l === "qr" ? "QR code" : LEVEL_LABEL[l].toLowerCase();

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
  // Parth's drill-down: click a district, organisation or coordinator to see what is under it; the breadcrumbs go back up.
  const [org, setOrg] = useState<{ id: string; name: string } | null>(null);
  const [coord, setCoord] = useState<{ id: string; name: string } | null>(null);
  const [filters, setFilters] = useState<Filters>({ time: saved.time ?? "last_15_days", signal: "all", status: "all" });
  const [custom, setCustom] = useState(saved.custom ?? { from: "", to: "" });
  // A coordinator has one arm, so it has no district choice.
  const [area, setAreaState] = useState<Area>(scopeKind === "coordinator" ? "all" : saved.area ?? "all");
  // District rows only make sense across districts: All UP groups by district unless the user picked otherwise
  // (a JFC login sees just Ghaziabad + Noida, so it starts by organisation); one district falls back to Organisation.
  const districtOk = instance === "UP" && area === "all" && scopeKind !== "coordinator";
  const levels: Level[] = scopeKind === "coordinator" ? ["coord", "qr"] : scopeKind === "owner" ? [...(districtOk ? ["district" as Level] : []), "coord", "qr"] : [...(districtOk ? ["district" as Level] : []), "org", "coord", "qr"];
  const fallback: Level = districtOk && !jfcUp ? "district" : scopeKind === "district" ? "org" : "coord";
  const allowed: Level[] = coord ? ["qr"] : org ? ["coord", "qr"] : levels;
  const level: Level = group && allowed.includes(group) ? group : coord ? "qr" : org ? "coord" : fallback;
  // An organisation or coordinator picked under one district means nothing under another.
  const setArea = (a: Area) => { setAreaState(a); setOrg(null); setCoord(null); };
  const setLevel = (l: Level) => setGroup(l);
  const [view, setView] = useState<View>(saved.view ?? "provider");
  // Top jobs tab: not remembered, the page opens on Jobs or Job seekers.
  const [roles, setRoles] = useState(false);
  const [source, setSource] = useState<Saved["source"]>(saved.source ?? "all");
  // Off by default so the figures match what the page always showed; on, they drop big employers or the Feb 2026 JobStack load.
  const [leave, setLeave] = useState(saved.leave ?? { big: false, jobstack: false });
  useEffect(() => {
    try { window.sessionStorage.setItem(storeKey, JSON.stringify({ time: filters.time, custom, view, source, area, group, leave } satisfies Saved)); } catch { /* ignore */ }
  }, [storeKey, filters.time, custom, view, source, area, group, leave]);
  const [more, setMore] = useState(false);
  useEffect(() => { try { setMore(window.localStorage.getItem("bluedots_more_details") === "1"); } catch { /* ignore */ } }, []);
  const toggleMore = (on: boolean) => { setMore(on); try { window.localStorage.setItem("bluedots_more_details", on ? "1" : "0"); } catch { /* ignore */ } };
  const [drawer, setDrawer] = useState<DrawerSpec | null>(null);
  const [find, setFind] = useState("");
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
  // The coordinators under the drill-down pick; null = everyone in the area.
  const scopeIds = coord ? [coord.id] : org ? orgs.find(o => o.id === org.id)?.ids ?? [] : null;
  // Every coordinator in the area, shown or not, with its name: QR row labels and "Needs attention".
  // eslint-disable-next-line react-hooks/exhaustive-deps -- inArea reads area and coordDistricts, both listed
  const areaCoords = useMemo(() => live.orgs.flatMap(o => o.coordinators.filter(c => inArea(c, o.name)).map(c => ({ id: c.id, name: scopeKind === "district" ? `${c.name} · ${o.name}` : c.name, short: c.name }))), [live.orgs, area, coordDistricts, scopeKind]);
  const areaQrs = useMemo(() => {
    if (!extras) return [];
    const names = new Map(areaCoords.map(c => [c.id, c.short] as const));
    // A QR link with no coordinator has no district, so it shows only under All UP (else its people would be in no row).
    return extras.qrs.filter(q => q.coordinatorId ? names.has(q.coordinatorId) : area === "all").map(q => ({ id: q.id, coordId: q.coordinatorId, name: q.coordinatorId ? `${q.title} · ${names.get(q.coordinatorId)}` : q.title }));
  }, [extras, areaCoords, area]);
  // QR level: one row per QR link of the coordinators in the chosen area, plus everyone who joined without a QR link.
  const qrRows = ((): (Agg & { coordId?: string | null })[] => {
    if (!extras) return [];
    const shows = (c?: ArmCounts) => hasCounts(c, view, windowed);
    const rows = areaQrs.filter(q => !scopeIds || (!!q.coordId && scopeIds.includes(q.coordId))).map(q => ({ ...q, ids: [q.id], c: extras.qrArms[q.id] })).filter(r => shows(r.c));
    const none = extras.qrArms[NO_QR];
    return area === "all" && !scopeIds && shows(none) ? [...rows, { id: NO_QR, name: "Not from a QR code", ids: [NO_QR], c: none }] : rows;
  })();
  // People and MSMEs with no coordinator organisation: in the "all" total, so they get their own row there.
  const unlinked = extras && area === "all" && hasCounts(extras.arms[UNATTRIBUTED], view, windowed) ? { id: UNATTRIBUTED, name: "No coordinator on record", ids: [UNATTRIBUTED], c: extras.arms[UNATTRIBUTED] } : null;
  // Totals add up every arm in the chosen area, shown or not. The server already limits arms to the login's scope.
  const sumArea = (src?: { arms: Record<string, ArmCounts> }) => src ? (area === "all" ? sumArms(Object.values(src.arms)) : sumArms(areaCoords.map(c => src.arms[c.id]))) : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sumArea reads area and areaCoords, both listed
  const total = useMemo(() => sumArea(extras), [extras, area, areaCoords]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sumArea reads area and areaCoords, both listed
  const prevTotal = useMemo(() => sumArea(prev), [prev, area, areaCoords]);
  // District choices: the UP districts that have a coordinator here, then Other UP when some have none.
  const areaOptions = useMemo((): [Area, string][] => {
    const found = new Set(live.orgs.flatMap(o => o.coordinators.map(c => districtOfCoord(c, o.name, coordDistricts))));
    return [["all", jfcUp ? "Ghaziabad + Noida" : scopeKind === "district" ? "All UP" : "All districts"], ...UP_DISTRICT_NAMES.filter(d => found.has(d)).map((d): [Area, string] => [d, d]), ...(found.has(OTHER_UP) ? [[OTHER_UP, "Other UP"] as [Area, string]] : [])];
  }, [live.orgs, coordDistricts, jfcUp, scopeKind]);
  const periodLabel = filters.time === "custom" ? customLabel(custom.from, custom.to) : PERIODS.find(([k]) => k === filters.time)?.[1] ?? "";
  const areaLabel = instance === "UP" ? areaOptions.find(([k]) => k === area)?.[1] ?? area : district;
  const baseLabel = scopeKind === "district" ? areaLabel : [scopeName, area !== "all" ? areaLabel : null].filter(Boolean).join(" · ");
  const scopeLabel = [baseLabel, org?.name, coord?.name].filter(Boolean).join(" · ");
  // Cards, Open today and the Total row follow the drill-down, like Parth's.
  const scopeSum = (src?: { arms: Record<string, ArmCounts> }) => src && scopeIds ? sumArms(scopeIds.map(id => src.arms[id])) : undefined;
  const shownTotal = scopeIds ? scopeSum(extras) : total;
  const shownPrev = scopeIds ? scopeSum(prev) : prevTotal;
  const P = shownTotal?.posts;
  const refreshAll = () => { live.refresh(); freshNext.current = true; void extrasQ.refetch(); if (prevWin) void prevQ.refetch(); };
  // The drawer: the whole page (the District filter's coordinators when one is picked), or one table row.
  const pageIds = scopeIds ?? (area === "all" ? null : areaCoords.map(c => c.id));
  const openFor = (rowLabel: string, ids: string[] | null, byQr = false): OpenNumber => (metric, mTitle, expected) => setDrawer({ metric, title: mTitle, rowLabel, ids, byQr, expected });
  const openPage = openFor("Total", pageIds);
  const drawerNames = useMemo(() => new Map<string, string>([...areaCoords.map(c => [c.id, c.name] as [string, string]), ...(extras?.qrs ?? []).map(q => [q.id, q.title] as [string, string])]), [areaCoords, extras?.qrs]);

  const needle = find.trim().toLowerCase();
  const hit = (name: string) => name.toLowerCase().includes(needle);
  const sumOf = (ids: string[]) => extras ? sumArms(ids.map(id => extras.arms[id])) : undefined;
  const byDistrict = level === "district" ? districtTree(orgs, (c, orgName) => districtOfCoord(c, orgName, coordDistricts), [...UP_DISTRICT_NAMES.map((d): [string, string] => [d, d]), [OTHER_UP, "Other UP"]], needle).map(d => ({ ...d, c: sumOf(d.ids) })) : [];
  type Entry = { key: string; a: Agg; onDrill?: () => void; qrCoord?: string };
  const reset = () => { setGroup(null); setFind(""); };
  const goArea = (a: Area) => { setArea(a); reset(); };
  const goOrg = (o: { id: string; name: string }) => { setOrg({ id: o.id, name: o.name }); setCoord(null); reset(); };
  const goCoord = (c: { id: string; name: string }) => { setCoord({ id: c.id, name: c.name }); reset(); };
  const keyN = (c?: ArmCounts) => (view === "provider" ? providerVals(c) : seekerVals(c)).find(v => v.key)?.n ?? 0;
  const entries: Entry[] = (level === "qr"
    ? qrRows.filter(r => r.id === NO_QR || !needle || hit(r.name)).map(r => ({ key: r.id, a: r, qrCoord: r.coordId ?? undefined }))
    : level === "district"
    ? byDistrict.map(d => ({ key: d.id, a: d, onDrill: () => goArea(d.key) }))
    : level === "org"
    ? orgs.filter(o => !needle || hit(o.name) || o.coords.some(c => hit(c.name))).map(o => ({ key: o.id, a: o, onDrill: () => goOrg(o) }))
    : orgs.flatMap(o => o.coords.filter(c => !scopeIds || scopeIds.includes(c.id)).map(c => ({ key: c.id, a: { ...c, name: !org && scopeKind === "district" ? `${c.name} · ${o.name}` : c.name }, onDrill: () => goCoord(c) }))).filter(e => !needle || hit(e.a.name))
  // Biggest first, like Parth's; rows with nothing stay at the bottom, greyed.
  ).sort((x, y) => keyN(y.a.c) - keyN(x.a.c) || x.a.name.localeCompare(y.a.name));
  if (level !== "qr" && !scopeIds && unlinked && (!needle || hit(unlinked.name))) entries.push({ key: UNATTRIBUTED, a: unlinked });
  if (level === "qr") { const i = entries.findIndex(e => e.key === NO_QR); if (i >= 0) entries.push(...entries.splice(i, 1)); }
  // Where you are, once: area (a picker on UP) › organisation › coordinator. The last one is the current level.
  const picker = instance === "UP" && scopeKind !== "coordinator";
  const crumbs: { label: string; go?: () => void }[] = [];
  crumbs.push({ label: baseLabel, go: org || coord ? () => { setOrg(null); setCoord(null); reset(); } : undefined });
  if (org) crumbs.push({ label: org.name, go: coord ? () => { setCoord(null); reset(); } : undefined });
  if (coord) crumbs.push({ label: coord.name });
  const back = crumbs.length > 1 ? crumbs[crumbs.length - 2].go : picker && area !== "all" ? () => goArea("all") : undefined;
  // Not while the first read of counts is in flight, when QR rows are still empty.
  const noEntries = entries.length === 0 && !extrasQ.isPending && !live.loading;
  const findLabel = level === "qr" ? "Find a QR code" : level === "district" ? "Find a district" : level === "coord" ? "Find a coordinator" : "Find an organisation";
  const emptyText = needle ? `Nothing matches “${find.trim()}”.` : `Nothing to show for ${scopeLabel} · ${periodLabel}.`;
  const activeCount = Number(!!needle) + Number(filters.time !== "last_15_days" && (filters.time !== "custom" || !!custom.from || !!custom.to)) + Number(source !== "all") + Number(area !== "all") + Number(leave.big) + Number(leave.jobstack);
  const vals = view === "provider" ? providerVals : seekerVals;
  const exportCsv = () => {
    const head = [LEVEL_LABEL[level], ...vals(undefined, more).map(v => v.pct ? `${v.label} (%)` : v.label)];
    const cells = (c?: ArmCounts) => vals(c, more).map(v => v.dash ? "" : v.n ?? "");
    const leftOut = [leave.big && "big employers", leave.jobstack && "Feb 2026 JobStack load"].filter(Boolean).join(" and ");
    downloadCsv(`my-blue-dots-${view === "provider" ? "jobs" : "job-seekers"}-${scopeLabel}-${periodLabel}.csv`.replace(/[^a-z0-9.+-]+/gi, "-").toLowerCase(), toCsv([[`${title} · ${scopeLabel} · ${periodLabel}${leftOut ? ` · leaving out ${leftOut}` : ""}`], head, ["Total", ...cells(shownTotal)], ...entries.map(e => [e.a.name, ...cells(e.a.c)])]));
  };

  const tableNote = live.isError || (!live.loading && !live.available)
    ? <SectionError text={live.error instanceof Error && live.error.message ? `Couldn't load organisation names: ${live.error.message}.` : "Couldn't load organisation names."} retry={live.retry} />
    : live.loading && !orgs.length ? <div className="space-y-2 p-4" aria-label="Loading breakdown"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-4/5" /></div>
    : null;
  const sizeBtn = "h-11 md:h-9";
  return <TooltipProvider delayDuration={150}><FailedCtx.Provider value={extrasQ.isError && !extras}><MoreCtx.Provider value={more}><QrFieldsCtx.Provider value={extras?.qrFields}><section className="space-y-5">
    {/* Header: the page and Refresh. */}
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="mr-auto text-2xl font-bold sm:text-3xl">{title}</h1>
      <Button variant="ghost" size="sm" className={cn(sizeBtn, "text-xs text-muted-foreground")} onClick={refreshAll} disabled={extrasQ.isFetching} title={readTime(extras?.readAt) ? `Read ${readTime(extras?.readAt)} IST` : undefined}><RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", extrasQ.isFetching && "animate-spin motion-reduce:animate-none")} />Refresh</Button>
    </div>

    {/* Band: which side, which period, which area. Everything below follows it. */}
    <div className="space-y-2 rounded-xl border bg-muted/40 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="What to show" className="inline-flex rounded-lg bg-muted p-0.5">
          {([["provider", "Jobs"], ["seeker", "Job seekers"], ["roles", "Top jobs"]] as const).map(([k, l]) => { const on = k === "roles" ? roles : !roles && view === k; return <button key={k} type="button" role="tab" aria-selected={on} onClick={() => { if (k === "roles") setRoles(true); else { setRoles(false); setView(k); } }} className={cn("min-h-11 rounded-md px-4 text-sm font-semibold md:min-h-9", on ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>{l}</button>; })}
        </div>
        {stateMenu}
        <FilterMenu label="Period" value={filters.time} options={PERIODS} onValueChange={v => setFilters(f => ({ ...f, time: v }))} size="lg" /><Tip text={DEFINE.period} />
        {filters.time === "custom" && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Input type="date" aria-label="From date" value={custom.from} max={custom.to || undefined} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} className="h-9 w-36 text-xs" />to<Input type="date" aria-label="To date" value={custom.to} min={custom.from || undefined} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} className="h-9 w-36 text-xs" /></span>}
        {!roles && view === "seeker" && <FilterMenu label="Seeker source" value={source} options={[["all", "All"], ["voice", "Bot call"], ["qr", "QR scan"], ["bulk", "Bulk upload"], ["self", "Self sign-up"]]} onValueChange={setSource} />}{!roles && view === "seeker" && <Tip text={DEFINE.source} />}
        <span className="flex-1" />
        {activeCount > 0 && <Button variant="ghost" size="sm" className={cn(sizeBtn, "text-xs text-muted-foreground")} onClick={() => { setFilters({ time: "last_15_days", signal: "all", status: "all" }); setCustom({ from: "", to: "" }); setSource("all"); setArea("all"); setFind(""); setLeave({ big: false, jobstack: false }); }}><X className="mr-1 h-3 w-3" />Clear ({activeCount})</Button>}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        {(roles || view === "provider") && <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-xs md:min-h-0"><Checkbox checked={leave.big} onCheckedChange={v => setLeave(l => ({ ...l, big: v === true }))} />Leave out big employers (100+ openings in total)<Tip text={DEFINE.bigEmployers} /></label>}
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-xs md:min-h-0"><Checkbox checked={!leave.jobstack} onCheckedChange={v => setLeave(l => ({ ...l, jobstack: v !== true }))} />Include Feb 2026 JobStack load<Tip text={DEFINE.jobstack} /></label>
      </div>
    </div>

    {/* Where you are: one line for area, organisation and coordinator. */}
    <nav aria-label="Where you are" className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-base font-semibold">
      {back && <Button variant="outline" size="sm" className={cn(sizeBtn, "mr-2")} onClick={back}><ChevronLeft className="mr-1 h-4 w-4" />Back</Button>}
      {crumbs.map((c, i) => <Fragment key={i}>{i > 0 && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}{i === 0 && picker
        ? <>{scopeKind !== "district" && scopeName && <span className="mr-1">{scopeName}</span>}<FilterMenu label="Area" value={area} options={areaOptions} onValueChange={goArea} active={false} /><span className="ml-1 font-normal"><Tip text={DEFINE.area} /></span></>
        : c.go ? <button type="button" onClick={c.go} className="min-h-11 font-medium text-primary hover:underline md:min-h-0">{c.label}</button> : <span aria-current="page">{c.label}</span>}</Fragment>)}
    </nav>

    {extrasQ.isError && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{extras ? "Couldn't refresh; showing earlier numbers" : "Couldn't load the counts"}{extrasQ.error instanceof Error ? `: ${extrasQ.error.message}` : ""}. <button type="button" className="font-medium underline" onClick={refreshAll}>Try again</button></p>}

    {roles ? <div className={cn("grid gap-4", instance === "UP" && extras?.zones && (area === "all" || area === "Ghaziabad") && "lg:grid-cols-2")}>
      <TopJobsCard data={extras?.topJobs} loading={extrasQ.isPending} error={extrasQ.isError} retry={refreshAll} periodLabel={periodLabel} note={area !== "all" ? `Covers everyone on this page, not only ${areaLabel}.` : undefined} />
      {instance === "UP" && extras?.zones && (area === "all" || area === "Ghaziabad") && <ZonesCard zones={extras.zones} />}
    </div> : <>
    <div className={cn(extrasQ.isPlaceholderData && "opacity-60 transition-opacity")}>
      <Headline view={view} today={P && (view === "provider"
        ? <p className="mt-1 text-[11px] text-muted-foreground sm:text-xs"><NumButton n={P.openings} metric="openPosts" title="Vacancies open today" onOpen={openPage} className="font-medium text-foreground" compact /> vacancies open today<Tip text={DEFINE.openPostsToday} /></p>
        : <p className="mt-1 text-[11px] text-muted-foreground sm:text-xs"><NumButton n={shownTotal!.open.livePeople} metric="openProfiles" title="Live job seekers today" onOpen={openPage} className="font-medium text-foreground" compact /> live today<Tip text={DEFINE.openProfilesToday} /></p>)} total={shownTotal} prev={shownPrev} days={prevWin && prev ? prevWin.days : null} unlinked={scopeKind === "district" && area === "all" && !scopeIds ? extras?.arms[UNATTRIBUTED] : undefined} failed={extrasQ.isError && !extras} onOpen={openPage} />
    </div>

    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-base font-semibold">{view === "provider" ? "Jobs" : "Job seekers"} by {levelWord(level)}</h2>
        {allowed.length > 1 && <FilterMenu label="See by" value={level} options={allowed.map((l): [Level, string] => [l, LEVEL_LABEL[l]])} onValueChange={setLevel} active={false} />}
        <Button variant="link" size="sm" className={cn(sizeBtn, "px-1 text-xs")} aria-pressed={more} onClick={() => toggleMore(!more)}>{more ? "Show fewer details" : "Show more details"}</Button>
        <Button variant="outline" size="sm" className={cn(sizeBtn, "border-primary text-primary")} onClick={exportCsv} disabled={!extras || !entries.length}><FileDown className="mr-2 h-4 w-4" />Download</Button>
        <label className="relative inline-flex w-full items-center sm:w-auto"><Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted-foreground" /><Input value={find} onChange={e => setFind(e.target.value)} placeholder={findLabel} aria-label={findLabel} className="h-11 w-full pl-7 text-xs sm:h-9 sm:w-64" /></label>
      </div>
      {tableNote ? <div className="rounded-xl border bg-card">{tableNote}</div> :
        <div className={cn("overflow-auto rounded-xl border bg-card", extrasQ.isFetching && "opacity-60 transition-opacity")}>
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
              <th scope="col" className="sticky left-0 z-10 bg-muted px-3 py-2 text-left font-medium">{LEVEL_LABEL[level]}</th>
              {vals(undefined, more).map(v => <Head key={v.label} label={v.label} help={v.help} hl={v.key} />)}
              {level === "qr" && <th scope="col" className="px-3 py-2"><span className="sr-only">QR code</span></th>}
            </tr></thead>
            <tbody>
              <tr className="border-t bg-muted/40 font-bold"><td className="sticky left-0 z-10 bg-muted px-3 py-2.5">Total</td>{vals(shownTotal, more).map(v => <Num key={v.label} v={v} onOpen={openPage} />)}{level === "qr" && <td />}</tr>
              {entries.map(e => <tr key={e.key} className="border-t hover:bg-muted/30">
                <td className="sticky left-0 z-10 min-w-[7.5rem] bg-card px-3 py-2.5 md:min-w-[12rem]">{e.onDrill ? <button type="button" onClick={e.onDrill} className={cn("min-h-11 text-left font-semibold hover:underline md:min-h-0", keyN(e.a.c) ? "text-primary" : "text-muted-foreground")}>{e.a.name}</button> : <span className={cn("font-medium", !keyN(e.a.c) && "text-muted-foreground")}>{e.a.name}</span>}</td>
                {vals(e.a.c, more).map(v => <Num key={v.label} v={v} onOpen={openFor(e.a.name, e.a.ids, level === "qr")} />)}
                {level === "qr" && <td className="px-3 py-1.5 text-right">{e.qrCoord && <QrButton instance={instance} coordId={e.qrCoord} linkId={e.key} title={e.a.name} />}</td>}
              </tr>)}
              {noEntries && <tr><td colSpan={vals(undefined, more).length + 1 + Number(level === "qr")} className="px-3 py-6 text-center text-muted-foreground">{emptyText}</td></tr>}
            </tbody>
          </table>
        </div>}
      <p className="text-xs text-muted-foreground">{level === "qr" ? `QR rows count the people and MSMEs who signed up through each QR link${area === "all" && !scopeIds ? "; everyone else is under \"Not from a QR code\", so the counts add up to the Total" : ", so they can add up to less than the Total: the rest joined another way"}. Press QR to see, copy or download the code.` : "The counts in the rows add up to the Total; percentages are worked out per row. " + `Click ${level === "org" ? "an" : "a"} ${levelWord(level)} to see what is under it. Click a number to see the records behind it.`}{instance === "UP" && area !== "all" && scopeKind === "district" && !scopeIds ? " People and MSMEs with no coordinator on record have no district, so they count only under All UP." : ""}</p>
    </div>

    </>}
    <p className="pt-2 text-xs text-muted-foreground">{readTime(extras?.readAt) ? `Read ${readTime(extras?.readAt)} IST from the Blue Dots tables. ` : ""}{leave.big && extras?.bigLeftOut ? `${fmt(extras.bigLeftOut)} big employers left out. ` : ""}{extras?.coverage ? coverageText(extras.coverage) : ""}</p>
    <NumberDrawer spec={drawer} onClose={() => setDrawer(null)} instance={instance} scope={scope} leave={leave} names={drawerNames} areaLabel={scopeLabel} periodLabel={periodLabel} />
  </section></QrFieldsCtx.Provider></MoreCtx.Provider></FailedCtx.Provider></TooltipProvider>;
}
