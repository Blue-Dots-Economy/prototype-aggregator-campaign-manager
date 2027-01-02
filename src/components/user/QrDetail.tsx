// My Blue Dots: one QR link's button, its detail dialog (counts, field completion, link) and PNG download.
import { createContext, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Download, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { fetchCoordinatorQrs, type QrRow } from "@/lib/scoped-seekers.functions";
import type { QrStats } from "@/lib/district-extras.model";
import { DEFINE, Tip } from "./BluedotsSections";

const fmt = (n: number) => n.toLocaleString("en-IN");

// Loaded with the first QR dialog, so it does not slow the page down.
const toPng = async (url: string, width: number) => (await import("qrcode")).default.toDataURL(url, { width, margin: 2, errorCorrectionLevel: "M" });
async function downloadQr(url: string, title: string) {
  try {
    const dataUrl = await toPng(url, 640);
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "qr"}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { console.error("QR download failed", e); toast.error("The QR code could not be made. Try again."); }
}
function qrDate(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}
/** The same strip of figures as the cards on the page. */
function Strip({ items }: { items: { label: string; n: number; help: string; sub?: string }[] }) {
  return <div className="flex divide-x rounded-md border bg-card">{items.map(f => <div key={f.label} className="min-w-0 flex-1 px-3 py-2.5">
    <div className="text-xs text-muted-foreground">{f.label} <Tip text={f.help} /></div>
    <div className="mt-1 text-xl font-semibold tabular-nums">{fmt(f.n)}</div>
    {f.sub && <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{f.sub}</p>}
  </div>)}</div>;
}
function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(null), 2000); return () => clearTimeout(t); }, [copied]);
  return <Button variant="outline" size="sm" disabled={!url} className="h-11 w-full md:h-9" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied("yes"), () => setCopied("no"))}>
    <Copy className="mr-2 h-3.5 w-3.5" /><span aria-live="polite">{copied === "yes" ? "Link copied" : copied === "no" ? "Couldn't copy" : "Copy link"}</span>
  </Button>;
}
export const QrStatsCtx = createContext<Record<string, QrStats> | undefined>(undefined);
type Field = { label: string; n: number; help: string };
/** Field completion: filled ÷ base, one row per detail, emptiest first. Names, base and the red rule are the table's. */
function FieldTable({ of, base, fields }: { of: string; base: number; fields: Field[] }) {
  const rows = fields.map(f => ({ ...f, pct: Math.round(f.n / base * 100) })).sort((a, b) => a.pct - b.pct);
  return <section>
    <h3 className="text-sm font-semibold">Field completion: {of}</h3>
    <p className="mt-0.5 text-xs text-muted-foreground">How many of the {fmt(base)} {of} have each detail filled in. % = filled in ÷ {fmt(base)}. Red when under 50%.</p>
    <table className="mt-2 w-full text-sm">
      <thead className="bg-muted text-xs text-muted-foreground"><tr><th scope="col" className="px-3 py-1.5 text-left font-medium">Detail</th><th scope="col" className="px-3 py-1.5 text-right font-medium">Filled in</th><th scope="col" className="px-3 py-1.5 text-right font-medium">%</th></tr></thead>
      <tbody>{rows.map(f => <tr key={f.label} className="border-t"><td className="px-3 py-1.5">{f.label} <Tip text={f.help} /></td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(f.n)}</td><td className={cn("px-3 py-1.5 text-right tabular-nums", f.pct < 50 && "text-red-600 dark:text-red-400")}>{f.pct}%</td></tr>)}</tbody>
    </table>
  </section>;
}
/** QR row: opens the code itself. The coordinator's QR list is read only when someone asks for it. */
export function QrButton({ instance, coordId, linkId, title }: { instance: string; coordId: string; linkId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const fn = useServerFn(fetchCoordinatorQrs);
  const q = useQuery({ queryKey: ["coord-qrs", instance, coordId], queryFn: () => fn({ data: { instance, coordinatorId: coordId } }), enabled: open, staleTime: 5 * 60_000 });
  const qr = q.data?.find(r => r.linkId === linkId) ?? null;
  const missing = open && (q.isError || (!!q.data && !qr));
  const btn = useRef<HTMLButtonElement>(null);
  return <>
    <Button ref={btn} variant="outline" size="sm" className="h-11 px-2.5 text-xs md:h-7" aria-label={missing ? `Retry loading the QR code for ${title}` : `QR code for ${title}`} title={missing ? "Couldn't load this QR code" : undefined} onClick={() => { setOpen(true); if (q.isError) void q.refetch(); }}>{open && q.isFetching ? <LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : missing ? "Retry" : "QR"}</Button>
    <QrDetailDialog qr={open ? qr : null} onClose={() => setOpen(false)} returnTo={btn} />
  </>;
}
function QrDetailDialog({ qr, onClose, returnTo }: { qr: QrRow | null; onClose: () => void; returnTo: RefObject<HTMLButtonElement | null> }) {
  const stats = useContext(QrStatsCtx)?.[qr?.linkId ?? ""];
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setImg(null); // never show the previous QR while the new one renders
    if (qr?.url) toPng(qr.url, 320).then(d => { if (alive) setImg(d); }).catch(() => {});
    return () => { alive = false; };
  }, [qr?.url]);
  return <Dialog open={!!qr} onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="max-w-2xl" onCloseAutoFocus={e => { if (returnTo.current) { e.preventDefault(); returnTo.current.focus(); } }}>
      {qr && <>
        <DialogHeader className="pr-6 text-left">
          <DialogDescription>{[qr.location, qr.eventDate ? `Event ${qrDate(qr.eventDate)}` : null].filter(Boolean).join(" · ")}{(qr.location || qr.eventDate) && " · "}<span className={cn(qr.status !== "live" && "text-red-600 dark:text-red-400")}>{qr.status === "live" ? "Code is live" : `Code is ${qr.status}`}</span></DialogDescription>
          <DialogTitle className="text-xl leading-snug">{qr.title}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-5 sm:grid-cols-[180px_minmax(0,1fr)]">
          <div className="flex flex-col items-center gap-2">
            <div className="rounded-md border bg-white p-2">{img ? <img src={img} alt="QR code" className="h-[150px] w-[150px]" /> : <div className="h-[150px] w-[150px] animate-pulse rounded bg-muted" />}</div>
            <Button variant="outline" size="sm" disabled={!qr.url} className="h-11 w-full md:h-9" onClick={() => downloadQr(qr.url, qr.title)}><Download className="mr-2 h-3.5 w-3.5" />Download PNG</Button>
            <CopyLink url={qr.url} />
            <p className="break-all text-center text-[11px] text-muted-foreground">{qr.url || "—"}</p>
          </div>
          <QrNumbers stats={stats} />
        </div>
      </>}
    </DialogContent>
  </Dialog>;
}
/** Everything this code brought, all time, in the page's own words. */
export function QrNumbers({ stats }: { stats?: QrStats }) {
  if (!stats) return <p className="text-sm text-muted-foreground">Nobody has signed up through this code yet.</p>;
  const { seekers: s, employers: e, posts: p } = stats.all, f = s.fields;
  const ofJoined = (n: number) => `${Math.round(n / s.signedUp * 100)}% of those who joined`;
  return <div className="min-w-0 space-y-4">
    <p className="text-xs text-muted-foreground">Everything this code has brought since it was made. The table follows the filters you pick, so its numbers can be smaller.</p>
    {s.signedUp > 0 && <Strip items={[
      { label: "Job seekers joined", n: s.signedUp, help: "People who signed up through this code. Each person counted once." },
      { label: "Joined and live now", n: s.live, help: "Of those, people with a profile employers can see right now. Someone with two profiles counts once.", sub: ofJoined(s.live) },
      { label: "Applied", n: s.applied, help: "Of those, people who have applied to at least one job.", sub: ofJoined(s.applied) },
    ]} />}
    {e.joined > 0 && <Strip items={[
      { label: "MSMEs joined", n: e.joined, help: "Shops and small businesses that signed up through this code. Each one counted once." },
      { label: "Job posts", n: p.periodLive, help: "Jobs these MSMEs posted that are open now. Unpublished and closed jobs are left out.", sub: p.total > p.periodLive ? `${fmt(p.total)} with unpublished and closed` : undefined },
      { label: "Vacancies", n: p.periodOpenings, help: DEFINE.periodOpenings },
    ]} />}
    {f.total > 0 && <FieldTable of={f.total === 1 ? "live job seeker profile" : "live job seeker profiles"} base={f.total} fields={[
      { label: "Has role wanted", n: f.role, help: "The profile names a job role. \"Any\" and \"NA\" do not count." },
      { label: "Has location", n: f.location, help: "The profile has a real location, not the default one." },
      { label: "Has education", n: f.education, help: "The profile gives an education level." },
      { label: "Has experience", n: f.experience, help: "The profile gives work experience." },
      { label: "Has age", n: f.age, help: "The profile gives an age." },
    ]} />}
    {p.periodLive > 0 && <FieldTable of={p.periodLive === 1 ? "live job post" : "live job posts"} base={p.periodLive} fields={[
      { label: "Has full location", n: p.periodLocated, help: "The post has its own map point, not just a city's centre or the default one." },
      { label: "Has job role", n: p.periodRole, help: "The post names a job role. \"Any\" and \"NA\" do not count." },
      { label: "Says how many needed", n: p.periodPositions, help: "The post says how many people it needs." },
      { label: "Has pay", n: p.periodPay, help: "The post gives a lowest or highest pay." },
    ]} />}
    <section>
      <h3 className="text-sm font-semibold">Sign-ups <Tip text="Job seekers and MSMEs together. Days are counted in India time, today included." /></h3>
      <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        {[["Last 7 days", fmt(stats.last7)], ["Last 30 days", fmt(stats.last30)], ["First", qrDate(stats.first)], ["Latest", qrDate(stats.last)]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>)}
      </dl>
    </section>
  </div>;
}
