// My Blue Dots: one QR link's button, its detail dialog (funnel, field completion, link) and PNG download.
import { createContext, useContext, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Download, LoaderCircle } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { fetchCoordinatorQrs, type QrRow } from "@/lib/scoped-seekers.functions";
import type { QrFields } from "@/lib/district-extras.model";

const fmt = (n: number) => n.toLocaleString("en-IN");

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
export const QrFieldsCtx = createContext<Record<string, QrFields> | undefined>(undefined);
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
export function QrButton({ instance, coordId, linkId, title }: { instance: string; coordId: string; linkId: string; title: string }) {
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
  const pct = (n: number) => qr?.seekers ? Math.round(n / qr.seekers * 100) : 0;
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
            <p className="text-xs text-muted-foreground">All time, whatever period the page shows.</p>
            {qr.seekers > 0 && <div className="flex items-stretch gap-2">
              <FunnelStage n={qr.seekers} label="Job seekers" sub="via this QR" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qr.liveProfiles} label="Live profile" sub={`${pct(qr.liveProfiles)}% of job seekers`} tone="text-emerald-600 dark:text-emerald-400" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qr.applied} label="Applied" sub={`${pct(qr.applied)}% of job seekers`} tone="text-blue-600 dark:text-blue-400" />
            </div>}
            {qr.providers > 0 && <div className="flex items-stretch gap-2">
              <FunnelStage n={qr.providers} label="MSMEs" sub="via this QR" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qf?.postings.total ?? 0} label="Job posts" sub="any status" />
              <span className="self-center text-muted-foreground">→</span>
              <FunnelStage n={qf?.postings.live ?? 0} label="Live job posts" sub="visible to job seekers" tone="text-violet-600 dark:text-violet-400" />
            </div>}
            {qr.seekers > 0 && !!qf?.seekers.total && <div className="rounded-xl border bg-muted/20"><FieldBars caption={`live job seeker profiles · ${fmt(qf.seekers.total)}`} items={FIELDS.map(f => ({ label: f.label, pct: Math.round(qf.seekers[f.key] / qf.seekers.total * 100) }))} /></div>}
            {qr.providers > 0 && !!qf?.postings.total && <div className="rounded-xl border bg-muted/20"><FieldBars caption={`MSME job posts · ${fmt(qf.postings.total)}`} items={[{ label: "Pay", pct: Math.round(qf.postings.salary / qf.postings.total * 100) }, { label: "Location", pct: Math.round(qf.postings.location / qf.postings.total * 100) }, { label: "Vacancies", pct: Math.round(qf.postings.positions / qf.postings.total * 100) }]} /></div>}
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
