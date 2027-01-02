// "What this number is made of": the records behind any number on My Blue Dots, split one level down, with an Excel download.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { Check, Download, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fetchNumberRecords, type Metric } from "@/lib/district-extras.functions";
import { KIND, SUMS_OPENINGS } from "@/lib/bluedots-records.model";
import { noQrRow } from "@/lib/district-extras.model";
import { cn } from "@/lib/utils";
import { saveXlsx } from "@/lib/xlsx";
import { toast } from "sonner";
import { recordsSheet } from "./bluedots-report";

const fmt = (n: number) => n.toLocaleString("en-IN");
export type DrawerSpec = {
  metric: Metric; title: string;
  /** Row the number belongs to ("Total", an organisation, a QR code); `ids` its coordinator arms or QR links, null = the whole page. */
  rowLabel: string; ids: string[] | null; byQr: boolean;
  /** A QR row counts only these coordinators' people and MSMEs; null = every coordinator. */ within: string[] | null;
  /** The number shown on the page, to check the records add up to it. */ expected?: number;
  /** Job numbers: only the jobs placed in this area by their own map point (`jobArea`). */ place?: string | null;
};
const NOTE: Partial<Record<Metric, string>> = {
  posts: "Live job posts created in the period. Their Vacancies column adds up to the Vacancies number.",
  vacancies: "The live job posts created in the period. Their Vacancies column adds up to the Vacancies number.",
  openPosts: "Every job post of this area that is open today, whatever the period. Their Vacancies column adds up to the number.",
  openProfiles: "Every job seeker of this area with a live profile today, whenever they joined. One row per person; Live profiles says how many they have.",
  noUsable: "People who joined in the period with no usable profile: none live with a real location plus a job role, education or experience. They need help to finish it.",
  noLiveJob: "MSMEs that joined in the period with no job post live today. They need help to post or publish one.",
};
const SHOWN = 10;

export function NumberDrawer({ spec, onClose, instance, scope, names, areaLabel, periodLabel, sourceLabel, readAt }: {
  spec: DrawerSpec | null; onClose: () => void; instance: string;
  scope: { from: string | null; to: string | null; source: string | null };
  /** Coordinator and QR names by id, for the split. */ names: Map<string, string>; areaLabel: string; periodLabel: string;
  /** The Joined through pick, when one is on. It narrows job seekers only. */ sourceLabel?: string;
  /** When the page's numbers were read; a new read opens new records. */ readAt?: number;
}) {
  const fn = useServerFn(fetchNumberRecords);
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  // The number that opened the drawer gets focus back on close (the drawer has no trigger of its own). Read before Radix moves focus in.
  const opener = useRef<HTMLElement | null>(null);
  // Cleared only once focus is handed back: Radix calls onCloseAutoFocus after the close render.
  if (spec && !opener.current && typeof document !== "undefined") opener.current = document.activeElement as HTMLElement | null;
  const q = useQuery({
    queryKey: ["number-records", instance, spec?.metric, spec?.ids?.join(",") ?? "", spec?.byQr, spec?.within?.join(",") ?? "", spec?.place ?? "", scope.from ?? "", scope.to ?? "", scope.source ?? "", readAt ?? 0],
    queryFn: () => fn({ data: { instance, metric: spec!.metric, ids: spec!.ids, byQr: spec!.byQr, within: spec!.within, place: spec!.place ?? null, ...scope } }),
    enabled: !!spec, staleTime: 2 * 60_000,
  });
  const d = q.data;
  const open = spec?.metric === "openPosts" || spec?.metric === "openProfiles";
  const kind = spec && KIND[spec.metric];
  const bySize = !!spec && SUMS_OPENINGS.has(spec.metric);
  const scopeText = spec ? [spec.rowLabel, areaLabel, open ? "open today" : periodLabel, sourceLabel && (kind === "seeker" || kind === "profile") ? `joined through: ${sourceLabel}` : null].filter(Boolean).join(" · ") : "";
  const cols = d?.rows[0] ? Object.keys(d.rows[0].cells) : [];
  const split = d?.split ?? [];
  const splitShown = showAll ? split : split.slice(0, 25);
  const sum = split.reduce((s, r) => s + r.n, 0);
  const download = () => {
    if (!d || !spec) return;
    const name = `${spec.title}, ${spec.rowLabel}, ${open ? "open today" : periodLabel}.xlsx`.replace(/[\\/:*?"<>|·]+/g, " ").replace(/\s+/g, " ");
    if (saving) return;
    setSaving(true);
    saveXlsx(recordsSheet(spec.title, scopeText, cols, d.rows.map(r => r.cells)), name).catch(e => { console.error("list download failed", e); toast.error("The list could not be made. Try again."); }).finally(() => setSaving(false));
  };
  return <Sheet open={!!spec} onOpenChange={o => { if (!o) { onClose(); setShowAll(false); } }}>
    <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl max-md:[&>button:first-child]:after:absolute max-md:[&>button:first-child]:after:-inset-3.5" onCloseAutoFocus={e => { const el = opener.current; opener.current = null; if (el && el !== document.body && el.isConnected) { e.preventDefault(); el.focus(); } }}>
      {spec && <>
        <SheetHeader className="pr-8 text-left">
          <SheetDescription>{scopeText}</SheetDescription>
          <SheetTitle className="text-xl">{spec.title}: {d ? fmt(d.total) : spec.expected !== undefined ? fmt(spec.expected) : "…"}</SheetTitle>
        </SheetHeader>
        {NOTE[spec.metric] && <p className="mt-2 text-sm text-muted-foreground">{NOTE[spec.metric]}</p>}
        {q.isPending ? <p className="py-10 text-center text-sm text-muted-foreground"><LoaderCircle className="mr-2 inline h-4 w-4 animate-spin motion-reduce:animate-none" />Loading the records…</p>
          : q.isError ? <p role="alert" className="py-10 text-center text-sm text-muted-foreground">Couldn't load the records. <Button variant="link" className="h-11 md:h-9" onClick={() => void q.refetch()}>Retry</Button></p>
          : d && <div className="mt-4 space-y-5">
            <Button variant="outline" className="h-11 md:h-9" onClick={download} disabled={!d.rows.length || saving}>{saving ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Download className="mr-2 h-4 w-4" />}Download these {fmt(d.rows.length)}</Button>
            {d.capped && <p className="text-xs text-muted-foreground">The download holds the {bySize ? "largest" : "newest"} {fmt(d.rows.length)} of {fmt(d.count)}.</p>}
            {split.length < 2 && spec.expected !== undefined && spec.expected !== d.total && <p className="text-xs text-amber-600 dark:text-amber-400">The page shows {fmt(spec.expected)}: counts read at different times. Reload the page to align.</p>}
            {split.length > 1 && <section>
              <h3 className="mb-1 text-sm font-semibold">By {d.by === "qr" ? "QR code or how they joined" : "coordinator"}</h3>
              <table className="w-full text-sm"><tbody>
                {splitShown.map(r => <tr key={r.key} className="border-t"><td className="py-1.5 pr-2 break-words">{names.get(r.key) ?? (r.key === "unattributed" ? "No coordinator on record" : noQrRow(r.key)?.name ?? `…${r.key.slice(-6)}`)}</td><td className="py-1.5 text-right tabular-nums">{fmt(r.n)}</td></tr>)}
              </tbody></table>
              {!showAll && split.length > 25 && <button type="button" className="mt-1 min-h-11 text-xs text-primary md:min-h-0" onClick={() => setShowAll(true)}>{split.length - 25} more</button>}
              <p className={cn("mt-1 text-xs", spec.expected === undefined || spec.expected === sum ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")}>
                Adds up to {fmt(sum)}{spec.expected === undefined || spec.expected === sum ? <Check className="ml-1 inline h-3.5 w-3.5" role="img" aria-label="Matches the page" /> : `, the page shows ${fmt(spec.expected)} (counts read at different times; reload the page to align)`}
              </p>
            </section>}
            <section>
              <h3 className="mb-1 text-sm font-semibold">{d.count > SHOWN ? `${bySize ? "Largest" : "Latest"} ${SHOWN} of ${fmt(d.count)}${d.total !== d.count ? " job posts" : ""}` : "All of them"}</h3>
              {!d.rows.length ? <p className="text-sm text-muted-foreground">Nothing to show.</p> : <div className="overflow-x-auto"><table className="w-full text-xs">
                <thead className="text-muted-foreground"><tr>{cols.map(c => <th key={c} scope="col" className="px-2 py-1.5 text-left font-medium whitespace-nowrap">{c}</th>)}</tr></thead>
                <tbody>{d.rows.slice(0, SHOWN).map(r => <tr key={r.id} className="border-t align-top">{cols.map(c => <td key={c} className="px-2 py-1.5 break-words">{c === "Listing" ? <a className="text-primary underline-offset-2 hover:underline" href={String(r.cells[c])} target="_blank" rel="noreferrer">Open</a> : String(r.cells[c])}</td>)}</tr>)}</tbody>
              </table></div>}
              <p className="mt-2 text-[11px] text-muted-foreground">Employer names are as the MSME entered them. Job seekers show as a short reference; their names and mobiles are not on this page.</p>
            </section>
          </div>}
      </>}
    </SheetContent>
  </Sheet>;
}
