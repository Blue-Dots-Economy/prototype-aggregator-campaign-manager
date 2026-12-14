import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight, Download, LoaderCircle } from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { useAuth } from "@/auth/context";
import { PageHeader } from "@/components/explain/PageHeader";
import { Stat } from "@/components/v2/Stat";
import { FreshnessChip } from "@/components/v2/FreshnessChip";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLiveRollup } from "@/components/user/live-rollup";
import { fetchV2District, type V2Qr } from "@/lib/bluedots-v2.functions";
import { coordinatorLabel } from "@/lib/mask-name";
import { fetchRegistrySets } from "@/lib/v2/registry-data.functions";
import { completenessPct, liveAndDraft, SET_SIZE, type CompletenessSet } from "@/lib/v2/registry-model";
import { cn } from "@/lib/utils";
import { CITY_INSTANCE, cityFor, type City } from "@/lib/v2/registry-city";
import { CitySelect } from "./CitySelect";

const fmt = (n: number) => n.toLocaleString("en-IN");
const tone = (pct: number) => (pct < 40 ? "bg-rose-500/80 text-white" : pct < 75 ? "bg-amber-400/80 text-amber-950" : "bg-emerald-500/80 text-white");
const MAX_COORDS = 15;
const MAX_SETS = 20;

async function downloadQr(url: string, title: string) {
  try {
    const a = document.createElement("a");
    a.href = await QRCode.toDataURL(url, { width: 640, margin: 2, errorCorrectionLevel: "M" });
    a.download = `${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "qr"}.png`;
    a.click();
  } catch {
    toast.error("Couldn't download the QR code");
  }
}

type Row = { id: string; org: string; name: string; live: number; draft: number; applied: number; completeness: number | null; qrs: V2Qr[] };

function Pct({ value }: { value: number | null }) {
  return value === null ? <span className="text-muted-foreground">No live profiles</span> : <span className="tabular-nums">{value}%</span>;
}

export function RegistryPage() {
  const { session } = useAuth();
  const [city, setCity] = useState<City>(() => cityFor(session?.district));
  const instance = CITY_INSTANCE[city];
  const [open, setOpen] = useState<string | null>(null);

  const rollup = useLiveRollup(instance);
  const v2Fn = useServerFn(fetchV2District);
  const v2 = useQuery({ queryKey: ["registry-v2", instance], queryFn: () => v2Fn({ data: { instance } }), staleTime: 5 * 60_000, retry: false });
  const setsFn = useServerFn(fetchRegistrySets);
  const sets = useQuery({ queryKey: ["registry-sets", instance], queryFn: () => setsFn({ data: { instance } }), staleTime: 5 * 60_000, retry: false });
  const d = v2.data;

  const rows = useMemo<Row[]>(() => {
    if (!d) return [];
    const qrsBy = new Map<string, V2Qr[]>();
    for (const q of d.qrs) qrsBy.set(q.coordinatorId, [...(qrsBy.get(q.coordinatorId) ?? []), q]);
    return rollup.orgs
      .flatMap((o) => o.coordinators.map((c) => {
        const m = d.seekers.byCoord[c.id];
        const { live, draft } = m ? liveAndDraft(m) : { live: 0, draft: 0 };
        return { id: c.id, org: o.name, name: coordinatorLabel(c.id, d.names[c.id] ?? null), live, draft, applied: m?.live.stats.applied ?? 0, completeness: m ? completenessPct(m.live.fields) : null, qrs: qrsBy.get(c.id) ?? [] };
      }))
      .filter((r) => r.live || r.draft || r.qrs.length)
      .sort((a, b) => b.live - a.live || b.draft - a.draft || a.name.localeCompare(b.name));
  }, [d, rollup.orgs]);

  const totals = d ? liveAndDraft(d.seekers.totals) : null;
  const coverage = `${instance} instance (includes out-of-region)`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Blue Dots"
        purpose="Who created how many Blue Dots, and how complete they are, so you know which organisation or coordinator to push."
        sources={["mastersheet"]}
        asOf={<FreshnessChip sources={[{ label: "Blue Dots pipeline", at: rollup.updatedAt ?? null }]} />}
        toolbar={<CitySelect value={city} onChange={(c) => { setCity(c); setOpen(null); }} coverage={coverage} />}
      />

      {v2.isError ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Couldn't load the Blue Dots registry. <Button variant="link" size="sm" onClick={() => void v2.refetch()}>Retry</Button>
        </Card>
      ) : !d || !totals ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin" />Loading the Blue Dots registry…</Card>
      ) : (
        <>
          <section className="space-y-2">
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Live seekers" value={totals.live} kind="count" source="mastersheet" />
              <Stat label="Live seekers who applied" value={d.seekers.totals.live.stats.applied} kind="count" source="mastersheet" />
              <Stat label="Live job postings" value={d.jobs.listings} kind="count" source="mastersheet" />
            </div>
            <p className="text-sm text-muted-foreground">
              Pipeline: {fmt(totals.draft)} people have only a draft profile. They are not counted as seekers until the profile goes live.
            </p>
            <p className="text-sm text-muted-foreground">
              Out-of-region: not countable yet. Registry profiles carry no state or district, so every number here covers the whole {instance} instance, not only {city}.
            </p>
          </section>

          <section className="space-y-2" aria-labelledby="trace-h">
            <h2 id="trace-h" className="text-base font-semibold">Traceability: organisation, coordinator, QR code</h2>
            <p className="text-xs text-muted-foreground">Ranked by live seekers. Completeness = share of role, location, experience, age and education filled on live profiles. Open a coordinator to see its QR codes.</p>
            {d.qrsFailed && <p className="text-xs text-amber-700 dark:text-amber-400">Some coordinators' QR codes could not be read; their QR lists may be short.</p>}
            {d.qrsCapped && <p className="text-xs text-muted-foreground">Showing the 2,000 QR codes that brought the most people.</p>}
            <Card className="overflow-x-auto p-0">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Organisation</TableHead>
                    <TableHead>Coordinator</TableHead>
                    <TableHead className="text-right">QR codes</TableHead>
                    <TableHead className="text-right">Live seekers</TableHead>
                    <TableHead className="text-right">Drafts (pipeline)</TableHead>
                    <TableHead className="text-right">Applied</TableHead>
                    <TableHead className="text-right">Completeness</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!rows.length && (
                    <TableRow><TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">{rollup.loading ? "Loading organisations…" : "No Blue Dots created in this instance yet."}</TableCell></TableRow>
                  )}
                  {rows.map((r) => (
                    <Fragment key={r.id}>
                      <TableRow>
                        <TableCell className="text-sm">{r.org}</TableCell>
                        <TableCell>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-left text-sm font-medium hover:underline disabled:no-underline disabled:opacity-70"
                            aria-expanded={open === r.id}
                            disabled={!r.qrs.length}
                            onClick={() => setOpen(open === r.id ? null : r.id)}
                          >
                            {r.qrs.length ? (open === r.id ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />) : null}
                            {r.name}
                          </button>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{fmt(r.qrs.length)}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{fmt(r.live)}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">{fmt(r.draft)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmt(r.applied)}</TableCell>
                        <TableCell className="text-right"><Pct value={r.completeness} /></TableCell>
                      </TableRow>
                      {open === r.id && r.qrs.map((q) => (
                        <TableRow key={q.linkId} className="bg-muted/30">
                          <TableCell className="text-xs text-muted-foreground">{q.location ?? ""}</TableCell>
                          <TableCell className="pl-8 text-xs">
                            <span className="flex items-center gap-2">
                              <Button variant="outline" size="icon" className="h-7 w-7 shrink-0" disabled={!q.url} aria-label={`Download QR code ${q.title}`} onClick={() => void downloadQr(q.url, q.title)}>
                                <Download className="h-3.5 w-3.5" />
                              </Button>
                              {q.title}
                            </span>
                          </TableCell>
                          <TableCell className="text-right text-xs text-muted-foreground">QR</TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{fmt(q.extra.live)}</TableCell>
                          <TableCell className="text-right text-xs tabular-nums text-muted-foreground">{fmt(q.extra.draft)}</TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{fmt(q.applied)}</TableCell>
                          <TableCell className="text-right text-xs"><Pct value={completenessPct(q.extra.fieldsLive)} /></TableCell>
                        </TableRow>
                      ))}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </section>

          <SetGrid rows={rows} sets={sets.data?.sets} loading={sets.isPending} failed={sets.isError} retry={() => void sets.refetch()} />

          <section className="space-y-1">
            <h2 className="text-base font-semibold">Signal strength by department</h2>
            <p className="text-sm text-muted-foreground">Not available: the registry has no department field on coordinators or profiles.</p>
          </section>
        </>
      )}
    </div>
  );
}

function SetGrid({ rows, sets, loading, failed, retry }: { rows: Row[]; sets?: Record<string, CompletenessSet[]>; loading: boolean; failed: boolean; retry: () => void }) {
  const shown = rows.filter((r) => sets?.[r.id]?.length).slice(0, MAX_COORDS);
  const cols = Math.min(MAX_SETS, Math.max(0, ...shown.map((r) => sets?.[r.id]?.length ?? 0)));
  return (
    <section className="space-y-2" aria-labelledby="sets-h">
      <h2 id="sets-h" className="text-base font-semibold">Completeness per set of {SET_SIZE}</h2>
      <p className="text-xs text-muted-foreground">
        Each coordinator's live seekers in the order they joined, cut into sets of {SET_SIZE}. A cell is the average completeness of that set. Red under 40%, amber under 75%, green above. Top {MAX_COORDS} coordinators by live seekers, first {MAX_SETS} sets.
      </p>
      {failed ? (
        <p className="text-sm text-muted-foreground">Couldn't load the sets. <Button variant="link" size="sm" onClick={retry}>Retry</Button></p>
      ) : loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin" />Loading sets…</p>
      ) : !shown.length ? (
        <p className="text-sm text-muted-foreground">No live seekers to group yet.</p>
      ) : (
        <Card className="overflow-x-auto p-3">
          <table className="border-separate border-spacing-1 text-xs" aria-label={`Completeness per set of ${SET_SIZE}`}>
            <thead>
              <tr>
                <th scope="col" className="pr-2 text-left font-medium text-muted-foreground">Coordinator</th>
                {Array.from({ length: cols }, (_, i) => <th key={i} scope="col" className="w-11 text-center font-medium text-muted-foreground">{i + 1}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="max-w-[12rem] truncate pr-2 text-left font-normal" title={`${r.org} · ${r.name}`}>{r.name}</th>
                  {Array.from({ length: cols }, (_, i) => {
                    const s = sets?.[r.id]?.[i];
                    if (!s) return <td key={i} />;
                    const thin = s.n < 30;
                    return (
                      <td key={i} title={`Set ${i + 1}, seekers ${fmt(i * SET_SIZE + 1)} to ${fmt(i * SET_SIZE + s.n)}: ${s.pct}% complete${thin ? `, thin (n=${s.n})` : ""}`} className={cn("h-8 w-11 rounded text-center tabular-nums", tone(s.pct), thin && "opacity-60")}>
                        {s.pct}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </section>
  );
}
