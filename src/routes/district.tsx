import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, Download, QrCode, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fetchDistrictDashboard } from "@/lib/district-dashboard.functions";
import { fmtDay, fmtNum, fmtWindow, isDay, nextLevel, pct, periodWindow, previousWindow, GZB, LEVEL_LABEL, type Level, type PeriodKey } from "@/lib/district-dashboard.model";
import { buildModel, defaultLevel, fieldShares, itemsFor, tableCells, JOB_FIELDS, keyOf, labelOf, levelsBelow, METRIC_LABEL, openNow, rowsFor, SEEKER_FIELDS, topRoles, total, underPath, type Metric, type Model, type RoleLine, type Step, type Tab } from "@/lib/district-dashboard.view";
import { DownloadDialog, NumberDrawer, QrDialog, recordSheet, RoleList, type DownloadChoice, type DrawerState } from "@/components/district/DistrictPanels";

type View = "jobs" | "seekers" | "top";
type Search = { tab: View; period: PeriodKey; from?: string; to?: string; path?: string; see?: Level };
const PERIODS: { value: PeriodKey; label: string }[] = [
  { value: "today", label: "Today" }, { value: "last7", label: "Last 7 days" }, { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" }, { value: "last_month", label: "Last month" }, { value: "all", label: "All time" }, { value: "custom", label: "Pick dates" },
];
const LEVELS: Level[] = ["district", "zone", "agg", "coord", "qr"];

export const Route = createFileRoute("/district")({
  head: () => ({ meta: [{ title: "District dashboard · Blue Dots" }] }),
  validateSearch: (s: Record<string, unknown>): Search => ({
    tab: s.tab === "seekers" || s.tab === "top" ? s.tab : "jobs",
    period: PERIODS.some(p => p.value === s.period) ? (s.period as PeriodKey) : "last7",
    from: isDay(s.from) ? s.from : undefined,
    to: isDay(s.to) ? s.to : undefined,
    path: typeof s.path === "string" && s.path.length < 600 ? s.path : undefined,
    see: LEVELS.includes(s.see as Level) ? (s.see as Level) : undefined,
  }),
  component: DistrictDashboard,
});

// The drill path lives in the link, so a shared link opens the same view: "district~Ghaziabad|zone~Modinagar".
const parsePath = (s?: string): Step[] => (s ? s.split("|").map(x => { const i = x.indexOf("~"); return { level: x.slice(0, i) as Level, key: x.slice(i + 1) }; }).filter(x => LEVELS.includes(x.level) && x.key) : []);
const showPath = (p: Step[]) => (p.length ? p.map(s => `${s.level}~${s.key}`).join("|") : undefined);
const BLUE = "text-blue-700 dark:text-blue-400";
const LOGIN_LABEL = { ekstep: "EkStep", hhh: "HHH", samadhan: "Samadhan" } as const;

function DistrictDashboard() {
  const fn = useServerFn(fetchDistrictDashboard);
  const q = useQuery({ queryKey: ["district-dashboard"], queryFn: () => fn(), staleTime: 5 * 60_000 });
  const model = useMemo(() => (q.data ? buildModel(q.data) : null), [q.data]);
  if (q.isError) return (
    <div className="mx-auto max-w-xl p-6 text-sm">
      <p className="mb-3">{/Unauthorized/.test(String(q.error)) ? "This dashboard is open to EkStep, HHH and Samadhan logins." : "Couldn't load the district dashboard."}</p>
      <Button variant="outline" size="sm" onClick={() => void q.refetch()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Try again</Button>
    </div>
  );
  if (!model) return (
    <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading the district dashboard">
      <div className="h-10 w-2/3 animate-pulse rounded bg-muted" /><div className="h-12 animate-pulse rounded bg-muted" />
      <div className="grid grid-cols-3 gap-3">{[0, 1, 2].map(i => <div key={i} className="h-20 animate-pulse rounded bg-muted" />)}</div>
      {[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="h-9 animate-pulse rounded bg-muted" />)}
    </div>
  );
  return <Dashboard m={model} />;
}

function Dashboard({ m }: { m: Model }) {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/district" });
  const set = (patch: Partial<Search>) => void navigate({ search: (s: Search) => ({ ...s, ...patch }), replace: true });
  const login = m.data.login;
  const path = parsePath(search.path);
  const below = levelsBelow(path, login);
  const see = search.see && below.includes(search.see) ? search.see : defaultLevel(path, login);
  const now = Date.now();
  // "Pick dates" with a date still empty shows the last 7 days, never all time.
  const picked = periodWindow(search.period, now, { from: search.from, to: search.to });
  const pending = search.period === "custom" && !picked;
  const w = pending ? periodWindow("last7", now) : picked;
  const prevW = previousWindow(w, m.data.firstDay);
  const periodText = pending ? `${fmtWindow(w)} (pick both dates)` : fmtWindow(w, m.data.firstDay);
  const periodLabel = pending ? "Last 7 days" : PERIODS.find(p => p.value === search.period)!.label;
  const keep = underPath(m, path);
  const rootLabel = login === "hhh" ? GZB : login === "samadhan" ? "Samadhan districts" : "All districts";
  const crumbs = [rootLabel, ...path.map(s => labelOf(m, s.level, s.key))];
  const area = crumbs[crumbs.length - 1];
  const tab: Tab = search.tab === "seekers" ? "seekers" : "jobs";
  const [details, setDetails] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem("bd-district-details") === "1");
  useEffect(() => { localStorage.setItem("bd-district-details", details ? "1" : "0"); }, [details]);
  const [find, setFind] = useState("");
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const [qr, setQr] = useState<{ label: string; url?: string } | null>(null);
  const [dl, setDl] = useState(false);
  const pickerRef = useRef<HTMLButtonElement>(null);

  const open = openNow(m, keep);
  const filters: [string, string][] = [
    ["Login", LOGIN_LABEL[login]], ["Tab", search.tab === "top" ? "Top jobs" : tab === "jobs" ? "Jobs" : "Job seekers"], ["Area", crumbs.join(" › ")],
    ["Period", `${periodLabel} · ${periodText}`], ["See by", LEVEL_LABEL[see]], ["Missing details", details ? "Shown" : "Hidden (always in downloads)"],
    ["Masking", "No names or mobile numbers are in this data"], ["Data till", m.data.dataTill ? new Date(m.data.dataTill).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "Unknown"],
  ];
  const openDrawer = (title: string, metric: Metric, rowKeep: (r: Parameters<typeof keep>[0]) => boolean, where: string, splitLevel: Level | null) =>
    setDrawer({ title, where, period: periodText, items: itemsFor(m, tab, metric, w, rowKeep), splitLevel, filters });

  const stale = m.data.dataTill ? now - Date.parse(m.data.dataTill) > 36 * 3_600_000 : false;
  const drill = (key: string) => {
    if (!nextLevel(see, key)) return;
    set({ path: showPath([...path, { level: see, key }]), see: undefined });
  };
  const goTo = (i: number) => set({ path: showPath(path.slice(0, i)), see: undefined });

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 sm:p-5">
      {/* Header, one line: open today follows the login and the drill-down, never the period. */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-lg font-semibold">District dashboard</h1>
        <span className="text-sm text-muted-foreground">Open today · {area}</span>
        <div className="flex gap-2">
          <button type="button" onClick={() => setDrawer({ title: "Open vacancies", where: area, period: "Open today", items: itemsFor(m, "jobs", "vacancies", null, keep), splitLevel: see, filters })}
            className="rounded-md border-2 border-blue-700 px-3 py-1 text-left dark:border-blue-400">
            <span className={`block text-lg font-semibold tabular-nums leading-tight ${BLUE}`}>{fmtNum(open.vacancies)}</span><span className="text-xs text-muted-foreground">Open vacancies</span>
          </button>
          <button type="button" onClick={() => setDrawer({ title: "Job seeker profiles", where: area, period: "Open today", items: itemsFor(m, "seekers", "profiles", null, keep), splitLevel: see, filters })}
            className="rounded-md border px-3 py-1 text-left">
            <span className="block text-lg font-semibold tabular-nums leading-tight">{fmtNum(open.profiles)}</span><span className="text-xs text-muted-foreground">Job seeker profiles</span>
          </button>
        </div>
        <span className="ml-auto text-xs text-muted-foreground">Viewing as {LOGIN_LABEL[login]}</span>
      </header>

      {(stale || m.data.warnings.length > 0) && (
        <div role="status" className="space-y-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
          {stale && <p className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Data is from {fmtDay(new Date(Date.parse(m.data.dataTill!) + 5.5 * 3_600_000).toISOString().slice(0, 10))}. The daily sync may be late.</p>}
          {m.data.warnings.map(t => <p key={t} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{t}</p>)}
        </div>
      )}

      {/* Period band: everything below is for this period only. */}
      <div className="flex flex-col gap-2 rounded-lg bg-muted px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div role="tablist" aria-label="Dashboard tabs" className="grid grid-cols-3 gap-1 sm:flex">
          {(["jobs", "seekers", "top"] as const).map(t => (
            <button key={t} role="tab" type="button" aria-selected={search.tab === t} onClick={() => set({ tab: t })}
              className={`min-h-10 rounded-md px-3 text-sm ${search.tab === t ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              {t === "jobs" ? "Jobs" : t === "seekers" ? "Job seekers" : "Top jobs"}
            </button>
          ))}
        </div>
        <Select value={search.period} onValueChange={v => set({ period: v as PeriodKey })}>
          <SelectTrigger ref={pickerRef} aria-label="Period" className="h-10 w-full rounded-full border-0 bg-blue-700 text-white sm:w-44 dark:bg-blue-500"><SelectValue /></SelectTrigger>
          <SelectContent>{PERIODS.map(p => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
        </Select>
        {search.period === "custom" && (
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="dd-from">From</label>
            <Input id="dd-from" type="date" value={search.from ?? ""} onChange={e => set({ from: e.target.value || undefined })} className="h-10 w-full sm:w-40" />
            <label className="sr-only" htmlFor="dd-to">To</label>
            <Input id="dd-to" type="date" value={search.to ?? ""} onChange={e => set({ to: e.target.value || undefined })} className="h-10 w-full sm:w-40" />
          </div>
        )}
        <span className="text-sm text-muted-foreground">Everything below is for {periodText}</span>
      </div>

      {search.tab === "top"
        ? <TopJobs m={m} w={w} periodText={periodText} />
        : <>
          <Cards m={m} tab={tab} w={w} prevW={prevW} keep={keep} allTime={!w} onOpen={(metric, title) => openDrawer(title, metric, keep, area, see)} />
          <TableBlock
            m={m} tab={tab} path={path} see={see} below={below} w={w} details={details} find={find} crumbs={crumbs} periodTag={`${periodLabel} · ${periodText}`}
            onFind={setFind} onDetails={setDetails} onSee={l => set({ see: l })} onBack={() => goTo(path.length - 1)} onCrumb={goTo} onDrill={drill}
            onPeriodTag={() => pickerRef.current?.focus()} onQr={setQr} onDownload={() => setDl(true)}
            onNumber={(title, metric, rowKeep, where, split) => openDrawer(title, metric, rowKeep, where, split)}
          />
        </>}

      <footer className="flex justify-between border-t pt-3 text-xs text-muted-foreground">
        <span>Data till {filters[7][1]}</span>
        <span>Locations come from each Blue Dot's map point, not a pincode.</span>
      </footer>

      <NumberDrawer m={m} state={drawer} onClose={() => setDrawer(null)} />
      <QrDialog qr={qr} onClose={() => setQr(null)} />
      {dl && <DownloadDialog open onClose={() => setDl(false)} filters={filters} area={area} period={periodText}
        choices={downloadChoices(m, tab, path, see, w)} />}
    </div>
  );
}

function change(now: number, before: number | null) {
  if (before === null) return "";
  if (!before) return now ? " · new against nothing in the period before" : " · same as the period before";
  const d = Math.round(((now - before) / before) * 100);
  return ` · ${d > 0 ? "+" : ""}${d}% against the period before (${fmtNum(before)})`;
}

function Cards({ m, tab, w, prevW, keep, allTime, onOpen }: { m: Model; tab: Tab; w: ReturnType<typeof periodWindow>; prevW: ReturnType<typeof periodWindow>; keep: (r: Parameters<ReturnType<typeof underPath>>[0]) => boolean; allTime: boolean; onOpen: (metric: Metric, title: string) => void }) {
  const val = (metric: Metric, win = w) => total(itemsFor(m, tab, metric, win, keep));
  const prev = (metric: Metric) => (prevW && !allTime ? val(metric, prevW) : null);
  const cards: { metric: Metric; title: string; hint: string; call?: Metric; callText?: string }[] = tab === "jobs"
    ? [
      { metric: "vacancies", title: "Vacancies", hint: "Openings on job posts added in the period that are open on the DPG today" },
      { metric: "posts", title: "Job posts", hint: "Job posts added in the period that are open today" },
      { metric: "msmes", title: "MSMEs joined", hint: "Employers who joined in the period", call: "callM", callText: "have no open job post" },
    ]
    : [
      { metric: "profiles", title: "Profiles", hint: `Profiles added in the period that are open today; ${fmtNum(val("usable"))} job seekers have a usable profile` },
      { metric: "joined", title: "Job seekers joined", hint: "Job seekers who joined in the period", call: "callS", callText: "have no usable profile" },
    ];
  return (
    <div className={`grid gap-2 ${tab === "jobs" ? "grid-cols-3" : "grid-cols-2"}`}>
      {cards.map((c, i) => {
        const v = val(c.metric);
        const calls = c.call ? val(c.call) : 0;
        return (
          <div key={c.metric} className={`rounded-lg border p-2 sm:p-3 ${i === 0 ? "border-blue-700 dark:border-blue-400" : ""}`}>
            <button type="button" className="w-full text-left" title={c.hint + change(v, prev(c.metric))} onClick={() => onOpen(c.metric, c.title)}>
              <span className={`block text-xl font-semibold tabular-nums sm:text-2xl ${i === 0 ? BLUE : ""}`}>{fmtNum(v)}</span>
              <span className="text-xs text-muted-foreground sm:text-sm">{c.title}</span>
            </button>
            {c.call && calls > 0 && (
              <button type="button" onClick={() => onOpen(c.call!, METRIC_LABEL[c.call!])} className="mt-1 block text-left text-xs text-red-700 underline-offset-2 hover:underline dark:text-red-400">
                {fmtNum(calls)} {c.callText}. Call list
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

type TableProps = {
  m: Model; tab: Tab; path: Step[]; see: Level; below: Level[]; w: ReturnType<typeof periodWindow>; details: boolean; find: string; crumbs: string[]; periodTag: string;
  onFind: (s: string) => void; onDetails: (b: boolean) => void; onSee: (l: Level) => void; onBack: () => void; onCrumb: (i: number) => void; onDrill: (key: string) => void;
  onPeriodTag: () => void; onQr: (q: { label: string; url?: string }) => void; onDownload: () => void;
  onNumber: (title: string, metric: Metric, keep: (r: Parameters<ReturnType<typeof underPath>>[0]) => boolean, where: string, split: Level | null) => void;
};
function TableBlock(p: TableProps) {
  const { m, tab, path, see, w } = p;
  const main: Metric = tab === "jobs" ? "vacancies" : "profiles";
  const fields = tab === "jobs" ? JOB_FIELDS : SEEKER_FIELDS;
  const keepPath = underPath(m, path);
  // Memo on the path string: parsePath makes a new array every render.
  const pathKey = path.map(s => `${s.level}~${s.key}`).join("|");
  const { rows, totalCell, byKey } = useMemo(() => {
    const keepP = underPath(m, path);
    const cells = tableCells(m, tab, w, keepP, see);
    return { rows: rowsFor(m, tab, path, see), totalCell: cells.total, byKey: cells.byKey };
  }, [m, tab, see, pathKey, w?.from, w?.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const empty = { v: 0, have: fields.map(() => 0), of: 0 };
  const totalRow = { v: totalCell.v, f: totalCell };
  const data = rows.map(r => { const c = byKey.get(r.key) ?? empty; return { ...r, keep: (x: Parameters<typeof keepPath>[0]) => keepPath(x) && keyOf(m, x, see) === r.key, v: c.v, f: c }; });
  const shown = p.find.trim() ? data.filter(r => r.label.toLowerCase().includes(p.find.trim().toLowerCase())) : data;
  const addsUp = data.reduce((s, r) => s + r.v, 0) === totalRow.v;
  const silent = data.filter(r => r.v === 0).length;
  const split = (key: string) => nextLevel(see, key);
  const where = (label?: string) => [...p.crumbs, ...(label ? [label] : [])].join(" › ");
  const PctCells = ({ f, rowKeep, label }: { f: { have: number[]; of: number }; rowKeep: (r: Parameters<typeof keepPath>[0]) => boolean; label?: string }) => <>
    {fields.map((fl, i) => {
      const v = pct(f.have[i], f.of);
      return (
        <td key={fl.bit} className="hidden px-2 py-1.5 text-right sm:table-cell">
          {v === null ? <span className="text-muted-foreground">–</span> :
            <button type="button" title={`${fmtNum(f.have[i])} of ${fmtNum(f.of)}. Click for the ones missing it.`} onClick={() => p.onNumber(`Missing: ${fl.label.replace(/^Has /, "").toLowerCase()}`, `miss:${fl.bit}`, rowKeep, where(label), null)}
              className={`tabular-nums underline-offset-2 hover:underline ${v < 50 ? "font-medium text-red-700 dark:text-red-400" : ""}`}>{v < 50 && <span className="sr-only">Below half: </span>}{v}%</button>}
        </td>
      );
    })}
  </>;
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {path.length > 0 && <Button variant="outline" size="sm" onClick={p.onBack}><ArrowLeft className="mr-1 h-3.5 w-3.5" />Back</Button>}
        <nav aria-label="Breadcrumb" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          {p.crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <span className="text-muted-foreground">›</span>}
              {i < p.crumbs.length - 1 ? <button type="button" className="underline-offset-2 hover:underline" onClick={() => p.onCrumb(i)}>{c}</button> : <span className="font-medium">{c}</span>}
            </span>
          ))}
        </nav>
        <button type="button" onClick={p.onPeriodTag} className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-800 dark:bg-blue-950 dark:text-blue-300">{p.periodTag}</button>
        {silent > 0 && <span className="text-xs text-muted-foreground">{silent} with nothing this period</span>}
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <div className="relative flex-1 sm:w-44 sm:flex-none">
            <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input aria-label={`Find a ${LEVEL_LABEL[see].toLowerCase()}`} placeholder={`Find ${LEVEL_LABEL[see].toLowerCase()}`} value={p.find} onChange={e => p.onFind(e.target.value)} className="h-9 pl-7" />
          </div>
          <Select value={see} onValueChange={v => p.onSee(v as Level)}>
            <SelectTrigger aria-label="See by" className="h-9 w-36"><SelectValue /></SelectTrigger>
            <SelectContent>{p.below.map(l => <SelectItem key={l} value={l}>See by {LEVEL_LABEL[l].toLowerCase()}</SelectItem>)}</SelectContent>
          </Select>
          <label className="hidden min-h-9 items-center gap-1.5 text-sm sm:flex"><input type="checkbox" checked={p.details} onChange={e => p.onDetails(e.target.checked)} />Show more details</label>
          <Button size="sm" variant="outline" onClick={p.onDownload}><Download className="mr-1.5 h-3.5 w-3.5" />Download</Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">{LEVEL_LABEL[see]}</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">{tab === "jobs" ? "Open vacancies added" : "Profiles"}</th>
              {p.details && fields.map(f => <th key={f.bit} scope="col" className="hidden px-2 py-2 text-right font-medium sm:table-cell">{f.label}</th>)}
              {see === "qr" && <th scope="col" className="w-10 px-2 py-2"><span className="sr-only">QR code</span></th>}
            </tr>
          </thead>
          <tbody>
            <tr className="border-t bg-muted/20 font-medium">
              <th scope="row" className="px-3 py-1.5 text-left">Total</th>
              <td className="px-3 py-1.5 text-right"><button type="button" className={`tabular-nums underline-offset-2 hover:underline ${BLUE}`} onClick={() => p.onNumber(METRIC_LABEL[main], main, keepPath, where(), see)}>{fmtNum(totalRow.v)}</button></td>
              {p.details && <PctCells f={totalRow.f} rowKeep={keepPath} />}
              {see === "qr" && <td />}
            </tr>
            {shown.map(r => {
              const unit = see === "qr" ? m.data.units[m.unitByKey.get(r.key) ?? -1] : undefined;
              const canDrill = !!split(r.key);
              return (
                <tr key={r.key} className={`border-t hover:bg-muted/30 ${r.v === 0 ? "text-muted-foreground" : ""}`}>
                  <th scope="row" className="px-3 py-1.5 text-left font-normal">
                    {canDrill ? <button type="button" className="min-h-8 text-left underline-offset-2 hover:underline" onClick={() => p.onDrill(r.key)}>{r.label}</button> : r.label}
                    {r.v === 0 && <span className="ml-2 text-xs">nothing this period</span>}
                  </th>
                  <td className="px-3 py-1.5 text-right"><button type="button" className="tabular-nums underline-offset-2 hover:underline" onClick={() => p.onNumber(METRIC_LABEL[main], main, r.keep, where(r.label), split(r.key))}>{fmtNum(r.v)}</button></td>
                  {p.details && <PctCells f={r.f} rowKeep={r.keep} label={r.label} />}
                  {see === "qr" && <td className="px-2 py-1">{unit && !r.key.startsWith("qr:x:") && <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`QR code for ${r.label}`} onClick={() => p.onQr({ label: r.label, url: unit.url })}><QrCode className="h-4 w-4" /></Button>}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{addsUp ? "Rows add up to the total ✓" : "Rows do not add up to the total. Please report this."}</p>
    </section>
  );
}

function downloadChoices(m: Model, tab: Tab, path: Step[], see: Level, w: ReturnType<typeof periodWindow>): DownloadChoice[] {
  const keepPath = underPath(m, path);
  const fields = tab === "jobs" ? JOB_FIELDS : SEEKER_FIELDS;
  const main: Metric = tab === "jobs" ? "vacancies" : "profiles";
  const table = () => {
    const rows = rowsFor(m, tab, path, see);
    const line = (label: string, k: (r: Parameters<typeof keepPath>[0]) => boolean) => {
      const f = fieldShares(m, tab, w, k);
      return [label, total(itemsFor(m, tab, main, w, k)), ...fields.map((_, i) => pct(f.have[i], f.of) ?? "")];
    };
    return { name: "This table", columns: [LEVEL_LABEL[see], tab === "jobs" ? "Open vacancies added" : "Profiles", ...fields.map(f => `${f.label} %`)],
      rows: [line("Total", keepPath), ...rows.map(r => line(r.label, x => keepPath(x) && keyOf(m, x, see) === r.key))] };
  };
  const qrs = () => {
    const used = new Set<number>();
    for (const r of [...m.seekers.map(s => s.rec), ...m.msmes.map(x => x.rec)]) if (keepPath(r)) used.add(r.q);
    return m.data.units.filter((u, i) => used.has(i) && u.level === "qr" && !u.key.startsWith("qr:x:"));
  };
  return [
    { id: "table", label: "This table", sheet: table },
    tab === "jobs"
      ? { id: "open", label: "All open job posts", sheet: () => recordSheet(m, itemsFor(m, "jobs", "vacancies", null, keepPath), "Open job posts") }
      : { id: "open", label: "All open profiles", sheet: () => recordSheet(m, itemsFor(m, "seekers", "profiles", null, keepPath), "Open profiles") },
    { id: "call", label: tab === "jobs" ? "Call list: MSMEs with no open job post" : "Call list: job seekers with no usable profile", sheet: () => recordSheet(m, itemsFor(m, tab, tab === "jobs" ? "callM" : "callS", w, keepPath), "Call list") },
    { id: "qr", label: "QR codes", sheet: () => ({ name: "QR codes", columns: ["QR code", "Link"], rows: qrs().map(u => [u.label, u.url ?? ""]) }), qrs },
  ];
}

function TopJobs({ m, w, periodText }: { m: Model; w: ReturnType<typeof periodWindow>; periodText: string }) {
  const login = m.data.login;
  const [mode, setMode] = useState<"new" | "live">("new");
  const [areaStep, setArea] = useState<Step | null>(null);
  const [zones, setZones] = useState(login === "hhh");
  const [names, setNames] = useState<{ line: RoleLine; side: string } | null>(null);
  const areas: Step[] = zones
    ? ["Ghaziabad City", "Loni & Tronica City", "Masuri & Dasna", "Modinagar", "Muradnagar", "Sahibabad & Mohan Nagar", "Vijaynagar", "Nearby districts", "Zone not known"].map(key => ({ level: "zone" as Level, key }))
    : m.data.districts.map(key => ({ level: "district" as Level, key }));
  const keep = (r: Parameters<ReturnType<typeof underPath>>[0]) => (!areaStep ? true : keyOf(m, r, areaStep.level) === areaStep.key) && (!zones || r.place.district === GZB);
  const { need, want } = topRoles(m, mode === "live" ? "live" : w, keep);
  const needMap = new Map(need.map(l => [l.group, l.value])), wantMap = new Map(want.map(l => [l.group, l.value]));
  const allLabel = zones ? "All Ghaziabad" : "All";
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {zones && login !== "hhh" && <Button variant="outline" size="sm" onClick={() => { setZones(false); setArea(null); }}><ArrowLeft className="mr-1 h-3.5 w-3.5" />Back</Button>}
        {[null, ...areas].map(a => (
          <button key={a?.key ?? "all"} type="button" onClick={() => setArea(a)} aria-pressed={areaStep?.key === a?.key}
            className={`min-h-9 rounded-full border px-3 text-sm ${areaStep?.key === a?.key ? "border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-400 dark:bg-blue-950 dark:text-blue-300" : ""}`}>{a?.key ?? allLabel}</button>
        ))}
        {!zones && areaStep?.key === GZB && <Button variant="outline" size="sm" onClick={() => { setZones(true); setArea(null); }}>See each zone</Button>}
      </div>
      <div role="radiogroup" aria-label="Which job posts and profiles" className="inline-flex rounded-md border p-0.5 text-sm">
        {([["new", "New in this period"], ["live", "All open now"]] as const).map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)} className={`min-h-9 rounded px-3 ${mode === v ? "bg-muted font-medium" : "text-muted-foreground"}`}>{l}</button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{mode === "new" ? `Live job posts and profiles added ${periodText === "All time" ? "at any time" : `from ${periodText}`}.` : "Every job post and profile open today."}</p>
      <div className="flex flex-col gap-4 sm:flex-row">
        <RoleList title="Employers need (vacancies)" lines={need} other={wantMap} onOpen={line => setNames({ line, side: "Employers need" })} />
        <RoleList title="Job seekers want (job seekers)" lines={want} other={needMap} onOpen={line => setNames({ line, side: "Job seekers want" })} />
      </div>
      <MergedNames state={names} onClose={() => setNames(null)} />
    </section>
  );
}

function MergedNames({ state, onClose }: { state: { line: RoleLine; side: string } | null; onClose: () => void }) {
  const rows = state ? [...state.line.names].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) : [];
  return (
    <SheetLite open={!!state} title={state ? `${state.line.group}: ${fmtNum(state.line.value)}` : ""} sub={state ? `${state.side} · ${rows.length} name${rows.length === 1 ? "" : "s"} merged into this role` : ""} onClose={onClose}>
      <ul className="divide-y rounded-md border text-sm">{rows.map(([n, c]) => <li key={n} className="flex justify-between gap-3 px-3 py-1.5"><span className="truncate">{n}</span><span className="tabular-nums">{fmtNum(c)}</span></li>)}</ul>
    </SheetLite>
  );
}

function SheetLite({ open, title, sub, onClose, children }: { open: boolean; title: string; sub: string; onClose: () => void; children: ReactNode }) {
  return (
    <Sheet open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader><SheetTitle>{title}</SheetTitle><SheetDescription>{sub}</SheetDescription></SheetHeader>
        <div className="mt-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
