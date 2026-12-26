import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fmtNum, LEVEL_LABEL, type Level } from "@/lib/district-dashboard.model";
import { keyOf, labelOf, splitBy, total, type Item, type Model, type RoleLine } from "@/lib/district-dashboard.view";
import { toast } from "sonner";
import { escapeHtml, fileName, htmlTable, openPrintWindow, printPdf, saveFile, toCsv, toExcel, type Cell, type Sheet as DataSheet } from "@/lib/district-dashboard.export";

const BLUE = "text-blue-700 dark:text-blue-400";

/** One row per record for lists and downloads. No names or mobiles exist in this data. */
export function recordSheet(m: Model, xs: { item: Item; value: number }[], name: string): DataSheet {
  const loc = (it: Item) => [it.rec.place.district, it.rec.place.original, it.rec.place.zone ?? "", labelOf(m, "agg", keyOf(m, it.rec, "agg")), labelOf(m, "coord", keyOf(m, it.rec, "coord")), labelOf(m, "qr", keyOf(m, it.rec, "qr"))];
  const head = ["District", "Original district", "Zone", "Aggregator", "Coordinator", "QR code"];
  const kind = xs[0]?.item.kind;
  const sorted = [...xs].sort((a, b) => (b.item.day ?? "").localeCompare(a.item.day ?? ""));
  if (kind === "post") return { name, columns: ["Job post ID", "Added on", "Job role", "Openings", ...head], rows: sorted.map(({ item }) => { const p = item as Extract<Item, { kind: "post" }>; return [p.id, p.day ?? "", p.role, p.openings, ...loc(p)]; }) };
  if (kind === "msme") return { name, columns: ["MSME ID", "Joined on", "First open job post on", ...head], rows: sorted.map(({ item }) => { const x = item as Extract<Item, { kind: "msme" }>; return [x.id, x.day ?? "", x.firstLive ?? "None", ...loc(x)]; }) };
  if (kind === "profile") return { name, columns: ["Job seeker ID (last 8)", "Added on", "Job role wanted", ...head], rows: sorted.map(({ item }) => { const p = item as Extract<Item, { kind: "profile" }>; return [m.seekers[p.seeker].id, p.day ?? "", p.role, ...loc(p)]; }) };
  return { name, columns: ["Job seeker ID (last 8)", "Joined on", "First usable profile on", ...head], rows: sorted.map(({ item }) => { const s = item as Extract<Item, { kind: "seeker" }>; return [s.id, s.day ?? "", s.firstUsable ?? "None", ...loc(s)]; }) };
}

export type DrawerState = { title: string; where: string; period: string; items: { item: Item; value: number }[]; splitLevel: Level | null; filters: [string, string][] };

/** Every number opens what it is made of: a split that adds up, the original districts, the latest 10. */
export function NumberDrawer({ m, state, onClose }: { m: Model; state: DrawerState | null; onClose: () => void }) {
  const items = useMemo(() => state?.items ?? [], [state]);
  const sum = total(items);
  const split = useMemo(() => (state?.splitLevel ? splitBy(m, items, state.splitLevel) : []), [m, items, state?.splitLevel]);
  const original = useMemo(() => splitBy(m, items, "original"), [m, items]);
  const sheet = useMemo(() => recordSheet(m, items, "Records"), [m, items]);
  const save = (ext: "csv" | "xls") => {
    if (!state) return;
    const name = fileName(state.title, state.where, state.period, ext);
    if (ext === "csv") saveFile(toCsv(sheet), name, "text/csv");
    else saveFile(toExcel([sheet, { name: "Filters", columns: ["Filter", "Value"], rows: state.filters }]), name, "application/vnd.ms-excel");
  };
  const Split = ({ title, rows }: { title: string; rows: { key: string; label: string; value: number }[] }) => (
    <section className="space-y-1">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="divide-y rounded-md border text-sm">
        {rows.map(r => <li key={r.key} className="flex justify-between gap-3 px-3 py-1.5"><span className="truncate">{r.label}</span><span className="tabular-nums">{fmtNum(r.value)}</span></li>)}
      </ul>
      <p className="text-xs text-muted-foreground">{total(rows) === sum ? "Adds up to ✓" : `Adds up to ${fmtNum(total(rows))}, not ${fmtNum(sum)}`}</p>
    </section>
  );
  return (
    <Sheet open={!!state} onOpenChange={o => { if (!o) onClose(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        {state && <>
          <SheetHeader>
            <SheetTitle className="flex items-baseline gap-2"><span className={`text-3xl tabular-nums ${BLUE}`}>{fmtNum(sum)}</span><span className="text-base">{state.title}</span></SheetTitle>
            <SheetDescription>{state.where} · {state.period}</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-5">
            {state.splitLevel && split.length > 0 && <Split title={`By ${LEVEL_LABEL[state.splitLevel].toLowerCase()}`} rows={split} />}
            {original.length > 0 && <Split title="By original district" rows={original} />}
            <section className="space-y-1">
              <h3 className="text-sm font-medium">Latest {Math.min(10, sheet.rows.length)} of {fmtNum(sheet.rows.length)}</h3>
              {sheet.rows.length === 0 ? <p className="text-sm text-muted-foreground">Nothing in this period.</p> :
                <div className="overflow-x-auto rounded-md border"><table className="w-full text-xs">
                  <thead className="bg-muted/50"><tr>{sheet.columns.slice(0, 4).map(c => <th key={c} className="px-2 py-1 text-left font-medium">{c}</th>)}</tr></thead>
                  <tbody>{sheet.rows.slice(0, 10).map((r, i) => <tr key={i} className="border-t">{r.slice(0, 4).map((c, j) => <td key={j} className="px-2 py-1">{typeof c === "number" ? fmtNum(c) : c}</td>)}</tr>)}</tbody>
                </table></div>}
            </section>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={!sheet.rows.length} onClick={() => save("xls")}><Download className="mr-1.5 h-3.5 w-3.5" />Download all (Excel)</Button>
              <Button variant="outline" size="sm" disabled={!sheet.rows.length} onClick={() => save("csv")}>CSV</Button>
            </div>
          </div>
        </>}
      </SheetContent>
    </Sheet>
  );
}

export async function qrPng(url: string, size = 640) { return QRCode.toDataURL(url, { width: size, margin: 2, errorCorrectionLevel: "M" }); }

export function QrDialog({ qr, onClose }: { qr: { label: string; url?: string } | null; onClose: () => void }) {
  const [img, setImg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let alive = true;
    setImg(null); setCopied(false);
    if (qr?.url) qrPng(qr.url, 320).then(d => { if (alive) setImg(d); }).catch(() => {});
    return () => { alive = false; };
  }, [qr?.url]);
  const download = async () => {
    if (!qr?.url) return;
    const a = document.createElement("a");
    a.href = await qrPng(qr.url);
    a.download = `${qr.label.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "qr"}.png`;
    a.click();
  };
  return (
    <Dialog open={!!qr} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>{qr?.label}</DialogTitle><DialogDescription>{qr?.url ? "Scan to sign up through this QR code." : "This QR code has no link in the source."}</DialogDescription></DialogHeader>
        {img && <img src={img} alt={`QR code for ${qr?.label}`} className="mx-auto h-56 w-56" />}
        <div className="flex gap-2">
          <Button className="flex-1" variant="outline" disabled={!qr?.url} onClick={() => void download()}><Download className="mr-1.5 h-3.5 w-3.5" />Download PNG</Button>
          <Button className="flex-1" variant="outline" disabled={!qr?.url} onClick={() => { void navigator.clipboard.writeText(qr!.url!).then(() => setCopied(true)); }}><Copy className="mr-1.5 h-3.5 w-3.5" />{copied ? "Copied" : "Copy link"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type DownloadChoice = { id: string; label: string; sheet: () => DataSheet; qrs?: () => { label: string; url?: string }[] };
/** One Download menu: pick what, check every filter and the first rows, then the format. */
export function DownloadDialog({ open, onClose, choices, filters, area, period }: { open: boolean; onClose: () => void; choices: DownloadChoice[]; filters: [string, string][]; area: string; period: string }) {
  const [pick, setPick] = useState(choices[0]?.id);
  useEffect(() => { if (open) setPick(choices[0]?.id); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const choice = choices.find(c => c.id === pick) ?? choices[0];
  const sheet = useMemo(() => (open && choice ? choice.sheet() : null), [open, choice]);
  const isQr = !!choice?.qrs;
  const go = async (fmt: "xls" | "csv" | "pdf") => {
    if (!choice || !sheet) return;
    const name = fileName(choice.label, area, period, fmt === "xls" ? "xls" : fmt);
    if (fmt === "csv") saveFile(toCsv(sheet), name, "text/csv");
    else if (fmt === "xls") saveFile(toExcel([sheet, { name: "Filters", columns: ["Filter", "Value"], rows: filters }]), name, "application/vnd.ms-excel");
    else {
      const win = openPrintWindow();
      if (!win) { toast.error("Allow pop-ups for this site to save a PDF."); return; }
      if (isQr) {
        const qrs = (choice.qrs!()).filter(q => q.url);
        const figs = await Promise.all(qrs.map(async q => `<figure><img src="${await qrPng(q.url!)}" alt=""><figcaption>${escapeHtml(q.label)}</figcaption></figure>`));
        printPdf(name, filters, `<div class="qr">${figs.join("")}</div>`, win);
      } else printPdf(name, filters, htmlTable(sheet), win);
    }
  };
  const cell = (c: Cell) => (typeof c === "number" ? fmtNum(c) : c);
  return (
    <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>Download</DialogTitle><DialogDescription>Check what goes into the file before you save it.</DialogDescription></DialogHeader>
        <fieldset className="space-y-1">
          <legend className="mb-1 text-sm font-medium">What</legend>
          {choices.map(c => (
            <label key={c.id} className="flex min-h-9 items-center gap-2 text-sm"><input type="radio" name="dl-what" checked={pick === c.id} onChange={() => setPick(c.id)} />{c.label}</label>
          ))}
        </fieldset>
        <section className="space-y-1">
          <h3 className="text-sm font-medium">Check</h3>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 rounded-md border p-3 text-xs">
            {filters.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>)}
            <dt className="text-muted-foreground">Rows</dt><dd>{fmtNum(sheet?.rows.length ?? 0)}</dd>
            <dt className="text-muted-foreground">Columns</dt><dd>{sheet?.columns.join(", ")}</dd>
          </dl>
          {sheet && sheet.rows.length > 0 && <div className="overflow-x-auto rounded-md border"><table className="w-full text-xs">
            <thead className="bg-muted/50"><tr>{sheet.columns.map(c => <th key={c} className="whitespace-nowrap px-2 py-1 text-left font-medium">{c}</th>)}</tr></thead>
            <tbody>{sheet.rows.slice(0, 5).map((r, i) => <tr key={i} className="border-t">{r.map((c, j) => <td key={j} className="whitespace-nowrap px-2 py-1">{cell(c)}</td>)}</tr>)}</tbody>
          </table></div>}
        </section>
        <div className="flex flex-wrap gap-2">
          {!isQr && <Button onClick={() => void go("xls")} disabled={!sheet?.rows.length}>Excel</Button>}
          {!isQr && <Button variant="outline" onClick={() => void go("csv")} disabled={!sheet?.rows.length}>CSV</Button>}
          <Button variant={isQr ? "default" : "outline"} onClick={() => void go("pdf")} disabled={!sheet?.rows.length}>{isQr ? "PDF, 6 per A4 page" : "PDF"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Top jobs: two short ranked lists side by side. */
export function RoleList({ title, lines, other, onOpen }: { title: string; lines: RoleLine[]; other: Map<string, number>; onOpen: (l: RoleLine) => void }) {
  return (
    <section className="min-w-0 flex-1 space-y-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {lines.length === 0 ? <p className="text-sm text-muted-foreground">Nothing here for this choice.</p> :
        <ol className="divide-y rounded-md border">
          {lines.slice(0, 5).map((l, i) => (
            <li key={l.group}>
              <button type="button" onClick={() => onOpen(l)} title={`Other side: ${fmtNum(other.get(l.group) ?? 0)} · ${l.names.size} name${l.names.size === 1 ? "" : "s"} merged`}
                className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted/50">
                <span className="w-4 text-muted-foreground">{i + 1}</span><span className="flex-1 truncate">{l.group}</span><span className={`tabular-nums ${i === 0 ? BLUE : ""}`}>{fmtNum(l.value)}</span>
              </button>
            </li>
          ))}
        </ol>}
    </section>
  );
}
