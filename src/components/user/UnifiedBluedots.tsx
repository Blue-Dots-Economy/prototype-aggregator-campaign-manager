import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X, Search, FileDown, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PeriodPicker } from "./PeriodPicker";
import { PickMenu } from "./PickMenu";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useLiveRollup } from "./live-rollup";
import { fetchDistrictExtras, fetchTopJobs, type Metric } from "@/lib/district-extras.functions";
import { upDistrictOf, programmeDistrict, PROGRAMME_DISTRICTS, noQrRow, UNATTRIBUTED, emptyArm, sumArms, qrTotals, byWay, type ArmCounts, type Coverage, type WayRow } from "@/lib/district-extras.model";
import { istDateKey, v2TimeRange } from "@/lib/bluedots-v2.model";
import { DEFINE, Headline, NumButton, SectionError, Tip, topGapText, TopJobsSection, WaysTable, zoneGapText, type OpenNumber } from "./BluedotsSections";
import { NumberDrawer, type DrawerSpec } from "./BluedotsDrawer";
import { looksLikeId, hasCounts, previousWindow, rowShows } from "./bluedots-metrics";
import { buildReport, type ReportSide } from "./bluedots-report";
import { saveXlsx } from "@/lib/xlsx";
import { toast } from "sonner";
import { instanceOf } from "@/lib/district-instance";
import { fmtDay, fmtWindow } from "@/lib/district-dashboard.model";
import { districtTree } from "./district-tree";
import { areaTotal, placedArms, placedQrArms } from "./placed-jobs";
import { JOB_METRICS } from "@/lib/bluedots-records.model";
import { QrButton, QrStatsCtx } from "./QrDetail";
import { PageHeader } from "@/components/explain/PageHeader";
import { ExplainContext } from "@/components/explain/ExplainContext";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PilotTiles } from "./PilotTiles";
import { glance } from "./pilot-people-jobs";
import { NoDataState } from "@/components/EmptyState";

/** One plain sentence on whether every record in the tables is counted somewhere on this page. */
function coverageText(c: Coverage) {
  const lost = [c.orphanPosts && `${fmt(c.orphanPosts)} job post${c.orphanPosts === 1 ? "" : "s"} whose creator isn't registered as an MSME`, c.orphanProfiles && `${fmt(c.orphanProfiles)} ${c.orphanProfiles === 1 ? "person" : "people"} with a profile who aren't registered as a job seeker`].filter(Boolean);
  const who = [c.unlistedSeekers && `${fmt(c.unlistedSeekers)} job seeker${c.unlistedSeekers === 1 ? "" : "s"}`, c.unlistedMsmes && `${fmt(c.unlistedMsmes)} MSME${c.unlistedMsmes === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
  const moved = who ? ` ${who} name${c.unlistedSeekers + c.unlistedMsmes === 1 ? "s" : ""} a coordinator that isn't in the list; they count under "No coordinator on record".` : "";
  const undated = c.undated ? ` ${fmt(c.undated)} sign-up${c.undated === 1 ? " has" : "s have"} no date, so ${c.undated === 1 ? "it counts" : "they count"} only in All time.` : "";
  return (lost.length ? `Not counted anywhere: ${lost.join("; ")}.` : "Every job seeker, MSME and job post on Blue Dots is counted.") + moved + undated + (c.testsLeftOut === false ? " Test accounts could not be told apart this time, so they may be counted." : " Test accounts are left out.");
}

const fmt = (n: number) => n.toLocaleString("en-IN");
type Level = "district" | "org" | "coord" | "qr";
type Agg = { id: string; name: string; ids: string[]; c?: ArmCounts; /** Why the row is there, for people with no QR code or no coordinator. */ why?: string;
  /** A district row: its job numbers are the jobs placed there (`jobArea`), whoever brought the MSME in. */ place?: string;
  /** A row with job numbers only (jobs placed in a district with no coordinator, or with no map point): not on the Job seekers tab. */ jobsOnly?: boolean };
type View = "seeker" | "provider";
/** True once the counts read has failed: missing numbers then show "—" instead of loading forever. */
const FailedCtx = createContext(false);
function Num({ v, onOpen }: { v: Val; onOpen?: OpenNumber }) {
  const failed = useContext(FailedCtx);
  return <td className={cn(td, v.key && "font-semibold", v.n ? v.tone : "text-muted-foreground")}>{v.formula ? <Formula v={v} /> : v.n && v.metric && onOpen ? <NumButton n={v.n} metric={v.metric} title={v.label} onOpen={onOpen} /> : valText(v, failed)}</td>;
}
/** A % you can open: which two counts it divides, and what each one is. */
function Formula({ v }: { v: Val }) {
  const f = v.formula!;
  return <Popover><PopoverTrigger asChild><button type="button" title="How this % is worked out" className="relative rounded tabular-nums after:absolute after:-inset-x-1 after:-inset-y-3 md:after:inset-0 underline decoration-dotted decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{v.n}%</button></PopoverTrigger>
    <PopoverContent align="end" className="w-72 text-left text-xs leading-relaxed">
      <p className="font-semibold">{v.label}</p>
      <p className="mt-1 text-base font-bold tabular-nums">{fmt(f.num)} ÷ {fmt(f.base)} = {v.n}%</p>
      <p className="mt-1"><b className="tabular-nums">{fmt(f.num)}</b> {f.numText}</p>
      <p><b className="tabular-nums">{fmt(f.base)}</b> {f.baseText}</p>
      <p className="mt-1 text-muted-foreground">Rounded to the nearest whole %. Red when under 50%.</p>
    </PopoverContent></Popover>;
}
type Val = { label: string; n?: number; tone?: string; help: string; pct?: boolean; metric?: Metric; dash?: boolean; /** Part of the key count, by how people joined. */ part?: "qr" | "rest"; /** The key column, highlighted like the first card. */ key?: boolean;
  /** For a %: the two counts it is worked out from, and what each one counts. */ formula?: { num: number; base: number; numText: string; baseText: string } };
const valText = (v: Val, failed: boolean) => v.dash ? "–" : v.n === undefined ? (failed ? "—" : "…") : v.pct ? `${v.n}%` : fmt(v.n);
/** A quality share: red under 50%, "–" when there is nothing to divide by. Keeps its two counts so the cell can show the sum. */
const share = (label: string, help: string, n: number | undefined, base: number | undefined, numText: string, baseText: string): Val => base === undefined || n === undefined ? { label, help, pct: true } : !base ? { label, help, dash: true } : { label, help, pct: true, n: Math.round(n / base * 100), tone: Math.round(n / base * 100) < 50 ? "text-red-600 dark:text-red-400" : undefined, formula: { num: n, base, numText, baseText } };
// Parth's table: the key number (the same figure as the highlighted card), then the quality share that matters most.
// "Show more details" adds the other counts in flow order (joined, then posts or profiles) and the rest of the shares.
/** The key number split by QR code or not; no columns without `split` (the QR code table already is that split). */
export type Split = { qr?: ArmCounts; rest?: ArmCounts };
const splitVals = (split: Split | undefined, metric: Metric, of: (c: ArmCounts) => number): Val[] => split ? [
  { label: "Through QR", n: split.qr && of(split.qr), help: DEFINE.throughQr, metric, part: "qr" },
  { label: "Without QR", n: split.rest && of(split.rest), help: DEFINE.withoutQr, metric, part: "rest" },
] : [];
export function providerVals(c?: ArmCounts, more = false, split?: Split): Val[] {
  const e = c?.employers, p = c?.posts;
  const of = "of live jobs posted in the period";
  return [
    ...(more ? [
      { label: "MSMEs joined", n: e?.joined, help: DEFINE.joined, metric: "msmes" },
      { label: "With a live job", n: e?.withLiveJob, help: DEFINE.withLiveJob, metric: "withLive" },
      { label: "Job posts", n: p?.periodLive, help: DEFINE.periodLive, metric: "posts" },
    ] satisfies Val[] : []),
    { label: "Vacancies", n: p?.periodOpenings, help: DEFINE.periodOpenings, metric: "vacancies", key: true },
    ...splitVals(split, "vacancies", c => c.posts.periodOpenings),
    ...(more ? [
      share("Has full location", `Share ${of} with a full location: their own map point, not just a city such as "Lucknow".`, p?.periodLocated, p?.periodLive, "of them have a full location (their own map point, not just a city's centre or the default one)", "live job posts created in the period"),
      share("Has job role", `Share ${of} with a job role.`, p?.periodRole, p?.periodLive, "of them name a job role", "live job posts created in the period"),
      share("Says how many needed", `Share ${of} saying how many people they need.`, p?.periodPositions, p?.periodLive, "of them say how many people they need", "live job posts created in the period"),
      share("Has pay", `Share ${of} with pay.`, p?.periodPay, p?.periodLive, "of them give pay", "live job posts created in the period"),
    ] satisfies Val[] : []),
    share("Jobs with minimum schema", `Share ${of}: ${DEFINE.minSchema}`, p?.periodMin, p?.periodLive, "of them have all five: job role, company name, full location, number of people needed and pay", "live job posts created in the period"),
  ];
}
export function seekerVals(c?: ArmCounts, more = false, split?: Split): Val[] {
  const s = c?.seekers, f = s?.fields;
  const of = "of live profiles of the people who signed up";
  return [
    ...(more ? [
      { label: "Job seekers joined", n: s?.signedUp, help: DEFINE.signedUp, metric: "seekers" },
      { label: "Not published", n: s && s.started - s.live, help: DEFINE.drafts, metric: "drafts" },
    ] satisfies Val[] : []),
    { label: "Joined and live now", n: s?.live, help: DEFINE.live, metric: "live", key: true },
    ...splitVals(split, "live", c => c.seekers.live),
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
/** One side of the Excel report: every number the page can show for it, in the table, the cards and under the cards. */
export function reportSide(v: View, total: ArmCounts | undefined, prev: ArmCounts | undefined, unlinked: ArmCounts | undefined, rows: { name: string; c?: ArmCounts; split?: Split }[], split?: Split, ways: WayRow[] = []): ReportSide {
  const f = v === "provider" ? providerVals : seekerVals, s = total?.seekers, e = total?.employers;
  const values = (c?: ArmCounts, s?: Split) => f(c, true, split && (s ?? {})).map(x => x.pct || x.dash ? { n: x.formula?.num, base: x.formula?.base } : { n: x.n });
  const before: Record<string, number | undefined> = v === "provider"
    ? { "MSMEs joined": prev?.employers.joined }
    : { "Job seekers joined": prev?.seekers.signedUp, "Joined and live now": prev?.seekers.live };
  const measures = f(undefined, true, split).map(x => ({ label: x.label, help: x.help, pct: x.pct, part: !!x.part }));
  const joined = ways.flatMap(w => (v === "provider" ? [["MSMEs joined", w.c.employers.joined], ["Job posts", w.c.posts.periodLive], ["Vacancies", w.c.posts.periodOpenings]] as const : [["Job seekers joined", w.c.seekers.signedUp], ["Joined and live now", w.c.seekers.live], ["Applied", w.c.seekers.applied]] as const)
    .filter(([, n]) => n > 0).map(([label, n]) => ({ label: `${label}: ${w.name}`, help: v === "provider" ? "Part of the number above, by how the MSME joined." : "Part of the number above, by how people joined.", n })));
  const noCoordinator = (n: number | undefined, who: string) => n ? [{ label: "No coordinator on record", help: `${who} who joined in this period with no coordinator on record. They are part of the joined number above.`, n }] : [];
  return {
    name: VIEW_LABEL[v], measures, total: values(total, split), before: measures.map(m => before[m.label]),
    also: v === "provider" ? [
      { label: "Have no live job", help: DEFINE.noLiveJob, n: e && e.joined - e.withLiveJob },
      ...noCoordinator(unlinked?.employers.joined, "MSMEs"),
      { label: "Vacancies open today", help: DEFINE.openPostsToday, n: total?.posts.openings },
      ...joined,
    ] : [
      { label: "With a usable profile", help: DEFINE.usable, n: s?.usable },
      { label: "Have no usable profile", help: DEFINE.noUsable, n: s && s.signedUp - s.usable },
      ...noCoordinator(unlinked?.seekers.signedUp, "People"),
      { label: "All live job seekers today", help: DEFINE.openProfilesToday, n: total?.open.livePeople },
      ...joined,
    ],
    rows: rows.map(r => ({ name: r.name, values: values(r.c, r.split) })),
  };
}
type Filters = { time: "all" | "custom" | "this_year" | "last_15_days" | "today" | "yesterday" | "this_week" | "last_week" | "this_month" | "last_month" };

function FilterMenu<T extends string>({ label, value, options, onValueChange, active = value !== "all", size = "sm", disabled, note }: { label: string; value: T; options: [T, string][]; onValueChange: (v: T) => void; active?: boolean; size?: "sm" | "lg"; /** Greyed out where the filter changes nothing; `note` says why. */ disabled?: boolean; note?: string }) {
  const selected = options.find(([v]) => v === value)?.[1] ?? value;
  const lg = size === "lg";
  return <DropdownMenu>
    <DropdownMenuTrigger asChild disabled={disabled}>
      <Button variant="outline" aria-label={`${label}: ${selected}${disabled && note ? `. ${note}` : ""}`} title={disabled ? note : undefined} disabled={disabled} className={cn("inline-flex h-auto min-h-11 items-center gap-1.5 rounded-lg border bg-muted/40 shadow-none md:min-h-9", lg ? "gap-2 border-primary/40 bg-primary/10 px-3.5 py-2 text-base font-extrabold text-foreground" : "px-2.5 py-1.5 text-[13px]", !lg && active && "border-primary/30 bg-primary/10 text-foreground")}>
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
/** "all", one of PROGRAMME_DISTRICTS, or "other" (any other district, or none known). */
type Area = string;
const OTHER_UP = "other";
// A coordinator's district: from its QR links and QR locations (server: coordDistricts), else its own or its organisation's name.
const districtOfCoord = (c: { id: string; name: string }, orgName: string, known: Record<string, string>) => programmeDistrict(known[c.id] ?? upDistrictOf(c.name) ?? upDistrictOf(orgName)) ?? OTHER_UP;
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
function Head({ label, help, hl }: { label: string; help: string; hl?: boolean }) {
  return <th scope="col" className={cn("px-3 py-2 text-right font-medium tabular-nums", hl && "font-semibold text-foreground")}><span className="inline-flex items-center gap-1">{label}<Tip text={help} /></span></th>;
}

const SOURCES = ["all", "voice", "qr", "bulk", "self"] as const;
type Saved = { time: Filters["time"]; custom: { from: string; to: string }; view: View; source: (typeof SOURCES)[number]; area: Area; group: Level | null };
const LEVELS: Level[] = ["district", "org", "coord", "qr"];
// Period, view, source, district and Group by survive a refresh or Back in this tab (sessionStorage), per page and district.
function cleanSaved(v: Partial<Saved>): Partial<Saved> {
  // A real calendar day, not after today in India (a link can carry 2026-02-31 or a future day).
  const day = (d: unknown) => typeof d === "string" && (d === "" || (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d && d <= istDateKey(Date.now())));
  const out: Partial<Saved> = {
    time: PERIODS.some(([k]) => k === v.time) ? v.time : undefined,
    custom: day(v.custom?.from) && day(v.custom?.to) ? { from: v.custom!.from, to: v.custom!.to } : undefined,
    view: v.view === "seeker" || v.view === "provider" ? v.view : undefined,
    source: SOURCES.includes(v.source as Saved["source"]) ? v.source : undefined,
    area: v.area === "all" || v.area === OTHER_UP || PROGRAMME_DISTRICTS.includes(v.area as string) ? v.area : undefined,
    group: LEVELS.includes(v.group as Level) ? v.group : undefined,
  };
  // Custom without usable dates would read as All time: drop it, so the default period applies.
  if (out.time === "custom" && !out.custom) out.time = undefined;
  return Object.fromEntries(Object.entries(out).filter(([, x]) => x !== undefined)) as Partial<Saved>;
}
function readSaved(key: string): Partial<Saved> {
  try { return cleanSaved(JSON.parse(window.sessionStorage.getItem(key) ?? "{}") as Partial<Saved>); } catch { return {}; }
}
// The page link carries the filters, so a copied link opens the same view. It wins over the tab's saved filters.
type LinkFilters = Pick<Saved, "time" | "custom" | "source" | "area"> & { /** The open tab; Jobs is the default. */ tab?: "seekers" | "top"; org?: string; coord?: string };
export function filtersFromSearch(search: string): Partial<LinkFilters> {
  const q = new URLSearchParams(search);
  const time = q.get("period") as Saved["time"] | null;
  const custom = time === "custom" ? { from: q.get("from") ?? "", to: q.get("to") ?? "" } : undefined;
  const id = (k: string) => { const v = q.get(k); return v && v.length <= 150 ? { [k]: v } : {}; };
  const tab = q.get("show");
  const { view: _v, group: _g, ...rest } = cleanSaved({ time: time ?? undefined, custom, source: (q.get("joined") ?? undefined) as Saved["source"] | undefined, area: q.get("area") ?? undefined });
  return { ...rest, ...(tab === "seekers" || tab === "top" ? { tab } : {}), ...id("org"), ...id("coord") };
}
export function searchWithFilters(search: string, f: LinkFilters): string {
  const q = new URLSearchParams(search);
  for (const k of ["period", "from", "to", "joined", "area", "show", "org", "coord"]) q.delete(k);
  if (f.time !== "last_15_days") q.set("period", f.time);
  if (f.time === "custom") { if (f.custom.from) q.set("from", f.custom.from); if (f.custom.to) q.set("to", f.custom.to); }
  if (f.source !== "all") q.set("joined", f.source);
  if (f.area !== "all") q.set("area", f.area);
  if (f.tab) q.set("show", f.tab);
  if (f.org) q.set("org", f.org);
  if (f.coord) q.set("coord", f.coord);
  const out = q.toString();
  return out ? `?${out}` : "";
}
const readTime = (t?: number) => t ? new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : null;

/** Who the page is for. The server limits every count to that scope; this only picks labels and Group by choices. */
type ScopeKind = "district" | "owner" | "coordinator";
const VIEW_LABEL: Record<View, string> = { provider: "Jobs", seeker: "Job seekers" };
const LEVEL_LABEL: Record<Level, string> = { district: "District", org: "Organisation", coord: "Coordinator", qr: "QR code" };
const levelWord = (l: Level) => l === "qr" ? "QR code" : LEVEL_LABEL[l].toLowerCase();

export function UnifiedBluedots({ district, title = "People & Jobs", jfcArea = false, scopeKind = "district", scopeName: givenName, stateMenu, layout }: {
  district: string; title?: string;
  /** UP JFC login: the server limits it to Ghaziabad + Noida coordinators. */ jfcArea?: boolean;
  scopeKind?: ScopeKind; /** Organisation or coordinator name for owner and coordinator logins. */ scopeName?: string;
  /** Admin's State picker, shown first in the toolbar. */ stateMenu?: ReactNode;
  /** The Results pilot login: answer first, tiles, job roles, then More detail. Every other login keeps the tabs. */ layout?: "pilot";
}) {
  const pilot = layout === "pilot";
  const instance = instanceOf(district) ?? "UP";
  const jfcUp = jfcArea && instance === "UP";
  const storeKey = `bluedots_filters_${title}_${scopeKind}_${district}`;
  // A link with any filter is the whole view: what this tab saved earlier must not mix into it. Only Group by, which no link carries, stays.
  const [{ saved, link }] = useState(() => {
    const saved = readSaved(storeKey), link = typeof window === "undefined" ? {} : filtersFromSearch(window.location.search);
    return { link, saved: Object.keys(link).length ? { group: saved.group, view: link.tab === "seekers" ? "seeker" as const : "provider" as const, ...link } : saved };
  });
  // Organisation and coordinator names only; every number comes from the one live read below.
  const live = useLiveRollup(instance);
  // The user's own Group by pick; null = the default for the district filter.
  const [group, setGroup] = useState<Level | null>(saved.group ?? null);
  // Parth's drill-down: click a district, organisation or coordinator to see what is under it; the breadcrumbs go back up.
  // A pick from the link has only its id; the name comes with the loaded list.
  const [orgPicked, setOrg] = useState<{ id: string; name: string } | null>(scopeKind === "district" && link.org ? { id: link.org, name: "…" } : null);
  const [coordPicked, setCoord] = useState<{ id: string; name: string } | null>(link.coord ? { id: link.coord, name: "…" } : null);
  const org = orgPicked && (live.orgs.find(o => o.id === orgPicked.id) ?? orgPicked);
  const coord = coordPicked && (live.orgs.flatMap(o => o.coordinators).find(c => c.id === coordPicked.id) ?? coordPicked);
  const [filters, setFilters] = useState<Filters>({ time: saved.time ?? "last_15_days" });
  const [custom, setCustom] = useState(saved.custom ?? { from: "", to: "" });
  // A coordinator has one arm, so it has no district choice.
  // Outside UP there is no Area menu, so a UP district from a link or saved filter must not apply unseen.
  const [area, setAreaState] = useState<Area>(scopeKind === "coordinator" || instance !== "UP" ? "all" : saved.area ?? "all");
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
  // Top jobs tab: kept in the link only, so the menu opens the page on Jobs or Job seekers.
  // The pilot has no Top jobs tab (job roles are its main table), so it never writes show=top back.
  const [roles, setRoles] = useState(link.tab === "top" && !pilot);
  // What the user last chose in this tab wins; a shared show=seekers link opens it in a fresh tab.
  const [moreOpen, setMoreOpenState] = useState(() => { let kept: string | null = null; try { kept = typeof window === "undefined" ? null : window.sessionStorage.getItem("pj-pilot-more"); } catch { /* storage blocked */ } return kept ? kept === "1" : link.tab === "seekers"; });
  const setMoreOpen = (o: boolean) => { setMoreOpenState(o); try { window.sessionStorage.setItem("pj-pilot-more", o ? "1" : "0"); } catch { /* storage blocked */ } };
  const [source, setSource] = useState<Saved["source"]>(saved.source ?? "all");
  const lastStep = useRef<string | null>(null), fromBack = useRef(false);
  // Back from this page's first entry fires popstate on the previous page: never write this page's filters into its link.
  const [here] = useState(() => typeof window === "undefined" ? "" : window.location.pathname);
  useEffect(() => {
    if (window.location.pathname !== here) return;
    try { window.sessionStorage.setItem(storeKey, JSON.stringify({ time: filters.time, custom, view, source, area, group } satisfies Saved)); } catch { /* ignore */ }
    try {
      const { pathname, search, hash } = window.location; const next = searchWithFilters(search, { time: filters.time, custom, source, area, tab: roles ? "top" : view === "seeker" ? "seekers" : undefined, org: orgPicked?.id, coord: coordPicked?.id });
      // A new district, organisation or coordinator is a step the browser's Back button undoes; other changes replace the entry.
      const step = [area, orgPicked?.id ?? "", coordPicked?.id ?? ""].join("|"), stepped = lastStep.current !== null && lastStep.current !== step && !fromBack.current;
      lastStep.current = step; fromBack.current = false;
      if (next !== search) window.history[stepped ? "pushState" : "replaceState"](window.history.state, "", pathname + next + hash);
    } catch { /* ignore */ }
  }, [storeKey, filters.time, custom, view, source, area, group, roles, orgPicked?.id, coordPicked?.id, here]);
  // Browser or phone Back after a drill-down: go up one level instead of leaving the page.
  useEffect(() => {
    const onBack = () => {
      if (window.location.pathname !== here) return;
      const l = filtersFromSearch(window.location.search);
      fromBack.current = true;
      setAreaState(scopeKind === "coordinator" || instance !== "UP" ? "all" : l.area ?? "all");
      setOrg(scopeKind === "district" && l.org ? { id: l.org, name: "…" } : null);
      setCoord(l.coord ? { id: l.coord, name: "…" } : null);
      reset();
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only clears Group by and the Find box
  }, [scopeKind, here]);
  const [more, setMore] = useState(false);
  useEffect(() => { try { setMore(window.localStorage.getItem("bluedots_more_details") === "1"); } catch { /* ignore */ } }, []);
  const toggleMore = (on: boolean) => { setMore(on); try { window.localStorage.setItem("bluedots_more_details", on ? "1" : "0"); } catch { /* ignore */ } };
  const [drawer, setDrawer] = useState<DrawerSpec | null>(null);
  const [find, setFind] = useState("");
  const currentIstDate = useCurrentIstDate();
  // Source narrows seekers only; MSME counts never depend on it.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- currentIstDate re-anchors open periods at IST midnight
  const scope = useMemo(() => ({ ...(filters.time === "custom" ? customRange(custom.from, custom.to) : timeRange(filters.time, Date.now())), source: source === "all" ? null : source }), [filters.time, custom, source, currentIstDate]);
  // Owner and coordinator logins often carry an id as their name: show the name from the loaded list.
  const mine = scopeKind === "owner" ? live.orgs : scopeKind === "coordinator" ? live.orgs.flatMap(o => o.coordinators) : [];
  const scopeName = (mine.length === 1 && mine[0].name) || (givenName && !looksLikeId(givenName) ? givenName : scopeKind === "owner" ? "Your organisation" : "Your QR codes");
  const extrasFn = useServerFn(fetchDistrictExtras);
  // Set by Try again only, so that one read skips the server's 2-minute shared table cache.
  const freshNext = useRef(false);
  const extrasQ = useQuery({ queryKey: ["district-extras", instance, scope.from ?? "", scope.to ?? "", scope.source ?? ""], queryFn: async () => {
    const fresh = freshNext.current; freshNext.current = false;
    // The window of the same length just before, for the deltas: counted from the same read, so both periods come in one call.
    const before = previousWindow(scope.from, scope.to, Date.now());
    return { ...await extrasFn({ data: { instance, ...scope, fresh, before: before && { from: before.from, to: before.to } } }), days: before?.days ?? null };
  }, placeholderData: (prev, prevQuery) => prevQuery?.queryKey[1] === instance ? prev : undefined, staleTime: 5 * 60_000, retry: 1 });
  const rawExtras = extrasQ.data;
  const coordDistricts = useMemo(() => rawExtras?.coordDistricts ?? {}, [rawExtras?.coordDistricts]);
  // A coordinator's own district: its QR codes, else the names.
  const inDistrict = (c: { id: string; name: string }, orgName: string) => area === "all" || districtOfCoord(c, orgName, coordDistricts) === area;
  // Parth: a picked district counts the jobs that are there (their own map point), whoever brought the MSME in.
  // MSMEs and job seekers stay with their coordinator's district (`keep`); a coordinator from elsewhere brings only its jobs here.
  const place = instance === "UP" && area !== "all" && scopeKind !== "coordinator" && rawExtras?.areaPosts ? area : null;
  const placedArea = useMemo(() => place ? rawExtras?.areaPosts?.[place] ?? {} : null, [place, rawExtras?.areaPosts]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- inDistrict reads area and coordDistricts, both listed
  const keep = useMemo(() => new Set(live.orgs.flatMap(o => o.coordinators.filter(c => inDistrict(c, o.name)).map(c => c.id))), [live.orgs, area, coordDistricts]);
  const extras = useMemo(() => rawExtras && placedArea ? { ...rawExtras, arms: placedArms(rawExtras.arms, placedArea, keep), qrArms: placedQrArms(rawExtras.qrArms, placedArea, keep) } : rawExtras, [rawExtras, placedArea, keep]);
  const prev = useMemo(() => rawExtras?.prev ? { arms: placedArea ? placedArms(rawExtras.prev, {}, keep) : rawExtras.prev } : undefined, [rawExtras?.prev, placedArea, keep]);
  const days = extras?.days ?? null;
  const windowed = !!scope.from || !!scope.to || !!scope.source;
  const inArea = (c: { id: string; name: string }, orgName: string) => inDistrict(c, orgName) || (!!placedArea && !!placedArea[c.id]);
  // Every listed organisation and coordinator of the area, with or without counts; organisation rows add up all their coordinators.
  const liveOrgs = useMemo(() => {
    const sum = (ids: string[]) => extras ? sumArms(ids.map(id => extras.arms[id])) : undefined;
    // A district shows only its own coordinators, so an organisation working in two districts splits between them.
    return live.orgs.map(o => {
      const mine = o.coordinators.filter(c => inArea(c, o.name));
      const ids = mine.map(c => c.id);
      return { id: o.id, name: o.name, ids, c: sum(ids), coords: mine.map(c => ({ id: c.id, name: c.name, ids: [c.id], c: sum([c.id]) })) };
    }).filter(o => o.coords.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inArea reads area and coordDistricts, both listed
  }, [live.orgs, extras, area, coordDistricts, placedArea]);
  // Remembered per district, so switching district never shows the previous one's organisations.
  const lastOrgs = useRef<{ instance: string; orgs: typeof liveOrgs }>({ instance, orgs: [] });
  useEffect(() => { if (liveOrgs.length) lastOrgs.current = { instance, orgs: liveOrgs }; }, [liveOrgs, instance]);
  const orgs = liveOrgs.length ? liveOrgs : live.loading && lastOrgs.current.instance === instance ? lastOrgs.current.orgs : [];
  // The coordinators under the drill-down pick; null = everyone in the area.
  // From every organisation in the area, not only the shown rows, so a drilled organisation with nothing in this view still totals its own coordinators.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- inArea reads area and coordDistricts, both listed
  const scopeIds = useMemo(() => coord ? [coord.id] : org ? (() => { const o = live.orgs.find(x => x.id === org.id); return o ? o.coordinators.filter(c => inArea(c, o.name)).map(c => c.id) : []; })() : null, [coord, org, live.orgs, area, coordDistricts, placedArea]);
  // Every coordinator in the area, shown or not, with its name: QR row labels and "Needs attention".
  // eslint-disable-next-line react-hooks/exhaustive-deps -- inArea reads area and coordDistricts, both listed
  const areaCoords = useMemo(() => live.orgs.flatMap(o => o.coordinators.filter(c => inArea(c, o.name)).map(c => ({ id: c.id, name: scopeKind === "district" ? `${c.name} · ${o.name}` : c.name, short: c.name }))), [live.orgs, area, coordDistricts, scopeKind, placedArea]);
  // The coordinators the page covers now: the drill-down pick, else the picked district's; null = everyone.
  // In a picked district its jobs include MSMEs with no coordinator on record.
  const pageIds = useMemo(() => scopeIds ?? (area === "all" ? null : [...areaCoords.map(c => c.id), ...(placedArea ? [UNATTRIBUTED] : [])]), [scopeIds, area, areaCoords, placedArea]);
  // QR level: one row per QR link these coordinators' people and MSMEs used, plus one per other way of joining, so the rows add up to the Total.
  const qrRows = useMemo((): (Agg & { coordId?: string | null })[] => {
    if (!extras) return [];
    const names = new Map(live.orgs.flatMap(o => o.coordinators.map(c => [c.id, c.name] as const)));
    const counts = qrTotals(extras.qrArms, pageIds);
    const rows = [...extras.qrs.map(q => ({ id: q.id, coordId: q.coordinatorId, name: q.coordinatorId && names.has(q.coordinatorId) ? `${q.title} · ${names.get(q.coordinatorId)}` : q.title })), ...Object.keys(counts).flatMap(id => { const r = noQrRow(id); return r ? [{ id, ...r }] : []; })];
    return rows.map(r => ({ ...r, ids: [r.id], c: counts[r.id] })).filter(r => hasCounts(r.c, "provider", windowed) || hasCounts(r.c, "seeker", windowed));
  }, [extras, live.orgs, pageIds, windowed]);
  // People and MSMEs with no coordinator organisation: in the "all" total, so they get their own row there.
  // In a picked district it holds only their jobs placed there; by district its jobs are already in the district rows.
  const unlinked = extras && (area === "all" || placedArea) ? { id: UNATTRIBUTED, name: "No coordinator on record", why: placedArea ? "Jobs placed here by MSMEs whose sign-up names no coordinator." : "Their sign-up names no coordinator. Click a number to see how they joined.", ids: [UNATTRIBUTED], c: level === "district" && extras.arms[UNATTRIBUTED] ? { ...extras.arms[UNATTRIBUTED], posts: emptyArm().posts } : extras.arms[UNATTRIBUTED] } : null;
  // Totals add up every arm in the chosen area, shown or not. The server already limits arms to the login's scope.
  // A picked district needs every coordinator name; until then its totals are unknown, not 0.
  // Every page of names is in: a later page that failed leaves some coordinators out.
  const allNames = live.available && !live.isPending && !live.hasNextPage;
  // An organisation from the link needs its name row too: its coordinators are not known before that.
  const namesReady = (area === "all" || allNames) && (!org || !!coord || live.orgs.some(o => o.id === org.id));
  // A link to an organisation or coordinator this login or district does not have falls back to the whole page.
  const badPick = allNames && !!extras && ((!!org && !live.orgs.some(o => o.id === org.id && o.coordinators.some(c => inArea(c, o.name)))) || (!!coord && !areaCoords.some(c => c.id === coord.id)) || (!!org && !!coord && !live.orgs.some(o => o.id === org.id && o.coordinators.some(c => c.id === coord.id))));
  // Replaces the link instead of adding a step, or Back would land on the bad link and bounce here again.
  useEffect(() => { if (badPick) { fromBack.current = true; setOrg(null); setCoord(null); } }, [badPick]);
  const namesFailed = !namesReady && !live.loading;
  const sumArea = (src?: { arms: Record<string, ArmCounts> }) => src && namesReady ? (area === "all" ? sumArms(Object.values(src.arms)) : sumArms([...areaCoords.map(c => src.arms[c.id]), ...(placedArea ? [src.arms[UNATTRIBUTED]] : [])])) : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sumArea reads area and areaCoords, both listed
  const total = useMemo(() => sumArea(extras), [extras, area, areaCoords, namesReady, placedArea]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sumArea reads area and areaCoords, both listed
  const prevTotal = useMemo(() => sumArea(prev), [prev, area, areaCoords, namesReady, placedArea]);
  // District choices: the programme districts that have a coordinator here, then Other districts when some are elsewhere.
  const areaOptions = useMemo((): [Area, string][] => {
    // Districts with a coordinator, and on UP districts where jobs are placed (Kanpur can have jobs and no coordinator).
    const found = new Set([...live.orgs.flatMap(o => o.coordinators.map(c => districtOfCoord(c, o.name, coordDistricts))), ...Object.keys(rawExtras?.areaPosts ?? {}).filter(k => k !== "unknown")]);
    return [["all", jfcUp ? "Ghaziabad + Noida" : scopeKind === "district" ? "All UP" : "All districts"], ...PROGRAMME_DISTRICTS.filter(d => found.has(d)).map((d): [Area, string] => [d, d]), ...(found.has(OTHER_UP) ? [[OTHER_UP, "Other districts"] as [Area, string]] : [])];
  }, [live.orgs, coordDistricts, jfcUp, scopeKind, rawExtras?.areaPosts]);
  const periodLabel = filters.time === "custom" ? customLabel(custom.from, custom.to) : PERIODS.find(([k]) => k === filters.time)?.[1] ?? "";
  const areaLabel = instance === "UP" ? areaOptions.find(([k]) => k === area)?.[1] ?? area : district;
  const baseLabel = scopeKind === "district" ? areaLabel : [scopeName, area !== "all" ? areaLabel : null].filter(Boolean).join(" · ");
  const scopeLabel = [baseLabel, org?.name, coord?.name].filter(Boolean).join(" · ");
  // Cards, Open today and the Total row follow the drill-down, like Parth's.
  const scopeSum = (src?: { arms: Record<string, ArmCounts> }) => src && scopeIds && namesReady ? sumArms(scopeIds.map(id => src.arms[id])) : undefined;
  const shownTotal = scopeIds ? scopeSum(extras) : total;
  const shownPrev = scopeIds ? scopeSum(prev) : prevTotal;
  const P = shownTotal?.posts;
  const refreshAll = () => { live.refresh(); freshNext.current = true; void extrasQ.refetch().then(() => { if (topIds && namesReady) void topQ.refetch(); }); };
  // The drawer: the whole page (the District filter's coordinators when one is picked), or one table row.
  // Top jobs follows the same District and drill-down picks as the cards: the whole page uses the counts' own list, a pick reads its coordinators.
  const topFn = useServerFn(fetchTopJobs);
  // Job seekers of the district's own coordinators; in a picked district the vacancies are the jobs placed there.
  const topIds = pageIds ? pageIds.filter(id => !placedArea || keep.has(id)).sort() : null;
  const postIds = place && scopeIds ? [...scopeIds].sort() : null;
  const topQ = useQuery({ queryKey: ["top-jobs", instance, scope.from ?? "", scope.to ?? "", scope.source ?? "", topIds?.join(",") ?? "", place ?? "", postIds?.join(",") ?? ""], queryFn: () => topFn({ data: { instance, ...scope, ids: topIds!, place, postIds } }), enabled: !!topIds && namesReady && !!extras, staleTime: 5 * 60_000, retry: 1 });
  // It waits for the counts: they hold each coordinator's district, and the server then answers from the read it just did.
  // Counts kept over from the previous filters are not this period's top jobs.
  const top = topIds ? topQ.data : extrasQ.isPlaceholderData ? undefined : extras;
  // Job numbers of a district row or a picked district list the jobs placed there; MSME numbers stay by coordinator.
  const openFor = (rowLabel: string, ids: string[] | null, byQr = false, rowPlace: string | null = place, within = byQr ? pageIds : null): OpenNumber => (metric, mTitle, expected) => {
    const job = JOB_METRICS.has(metric), byPlace = job ? rowPlace : null;
    // Coordinator ids: every coordinator for the jobs of a district row, and only the district's own ones for MSMEs and job seekers.
    const coords = (list: string[] | null) => job ? (byPlace && byPlace !== place ? null : list) : list && placedArea ? list.filter(id => keep.has(id)) : list;
    // Numbers kept from the previous period while the new ones load are not the drawer's count: no mismatch warning then.
    setDrawer({ metric, title: mTitle, rowLabel, ids: byQr ? ids : coords(ids), byQr, within: byQr ? coords(within) : null, expected: extrasQ.isPlaceholderData ? undefined : expected, place: byPlace });
  };
  // Inside one coordinator the records split by QR code; anywhere else by coordinator.
  const openPage = coord || scopeKind === "coordinator" ? openFor("Total", null, true) : openFor("Total", pageIds);
  const drawerNames = useMemo(() => new Map<string, string>([...areaCoords.map(c => [c.id, c.name] as [string, string]), ...(extras?.qrs ?? []).map(q => [q.id, q.title] as [string, string])]), [areaCoords, extras?.qrs]);

  const needle = find.trim().toLowerCase();
  const hit = (name: string) => name.toLowerCase().includes(needle);
  const sumOf = (ids: string[]) => extras ? sumArms(ids.map(id => extras.arms[id])) : undefined;
  // By district, job numbers follow each job's own place: a district with jobs but no coordinator gets a row, and jobs with no map point
  // are "Location not known". MSMEs and job seekers stay with their coordinator's district.
  const byDistrict = level === "district" ? (() => {
    const ap = rawExtras?.areaPosts ?? {}, order: [string, string][] = [...PROGRAMME_DISTRICTS.map((d): [string, string] => [d, d]), [OTHER_UP, "Other districts"]];
    const tree = districtTree(orgs, (c, orgName) => districtOfCoord(c, orgName, coordDistricts), order, needle).map(d => ({ ...d, place: d.key, c: { ...(sumOf(d.ids) ?? emptyArm()), posts: areaTotal(ap[d.key]) } }));
    const have = new Set(tree.map(d => d.key));
    const jobsOnly = [...order.filter(([k]) => !have.has(k)), ["unknown", "Location not known"] as [string, string]]
      .filter(([k, label]) => ap[k] && (!needle || label.toLowerCase().includes(needle)))
      .map(([k, label]) => ({ id: `d:${k}`, key: k, name: label, ids: [] as string[], orgs: [], open: false, place: k, jobsOnly: true, c: { ...emptyArm(), posts: areaTotal(ap[k]) }, why: k === "unknown" ? "Job posts with no map point of their own, so no district." : undefined }));
    return [...tree, ...jobsOnly];
  })() : [];
  // Everything on the page, by how people and MSMEs joined.
  const ways = shownTotal && extras ? byWay(qrTotals(extras.qrArms, pageIds)) : undefined;
  // One row the same way. A district row counts the jobs placed there, whoever brought the MSME in.
  const waysOf = (a: Agg): WayRow[] => !rawExtras || !extras ? [] : byWay(level === "district"
    ? qrTotals(placedQrArms(rawExtras.qrArms, a.place ? rawExtras.areaPosts?.[a.place] ?? {} : {}, new Set(a.ids)), null)
    : qrTotals(extras.qrArms, a.ids));
  const splitOf = (w?: WayRow[]): Split => w?.length ? { qr: w.find(x => x.way === "qr")!.c, rest: sumArms(w.filter(x => x.way !== "qr").map(x => x.c)) } : {};
  // The QR code table already lists each code and way of joining on its own row.
  const splitCols = level !== "qr";
  const openPart = (part: Val["part"], name: string, w: WayRow[] | undefined, within: string[] | null, rowPlace: string | null = place) => openFor(`${name}, ${part === "qr" ? "through QR" : "without QR"}`, (w ?? []).filter(x => (x.way === "qr") === (part === "qr")).flatMap(x => x.keys), true, rowPlace, within);
  type Entry = { key: string; a: Agg; onDrill?: () => void; qrCoord?: string };
  const reset = () => { setGroup(null); setFind(""); };
  const goArea = (a: Area) => { setArea(a); reset(); };
  const goOrg = (o: { id: string; name: string }) => { setOrg({ id: o.id, name: o.name }); setCoord(null); reset(); };
  const goCoord = (c: { id: string; name: string }) => { setCoord({ id: c.id, name: c.name }); reset(); };
  const keyN = (v: View, c?: ArmCounts) => (v === "provider" ? providerVals(c) : seekerVals(c)).find(v => v.key)?.n ?? 0;
  // The rows of one side. The report takes both sides, whichever tab is open.
  const entriesFor = (v: View): Entry[] => {
    const list: Entry[] = (level === "qr"
      ? qrRows.filter(r => !needle || hit(r.name)).map(r => ({ key: r.id, a: r, qrCoord: r.coordId ?? undefined }))
      : level === "district"
      ? byDistrict.map(d => ({ key: d.id, a: d, onDrill: d.key === "unknown" ? undefined : () => goArea(d.key) }))
      : level === "org"
      ? orgs.filter(o => !needle || hit(o.name) || o.coords.some(c => hit(c.name))).map(o => ({ key: o.id, a: o, onDrill: () => goOrg(o) }))
      : orgs.flatMap(o => o.coords.filter(c => !scopeIds || scopeIds.includes(c.id)).map(c => ({ key: c.id, a: { ...c, name: !org && scopeKind === "district" ? `${c.name} · ${o.name}` : c.name }, onDrill: () => goCoord(c) }))).filter(e => !needle || hit(e.a.name))
    // Biggest first, like Parth's; rows with nothing stay at the bottom, greyed.
    // Every organisation shows, also with 0, and so does every coordinator of a picked one; the other lists leave empty rows out.
    // In a picked district, a row that is there only for the jobs placed in it has no job seekers here.
    ).filter(e => v === "provider" || (!(e.a as Agg).jobsOnly && (!placedArea || level === "qr" || e.a.ids.some(id => keep.has(id)))))
    .filter(e => level === "org" || (level === "coord" && !!org) || rowShows(e.a.c, v, windowed, level === "qr")).sort((x, y) => keyN(v, y.a.c) - keyN(v, x.a.c) || x.a.name.localeCompare(y.a.name));
    if (level !== "qr" && !scopeIds && unlinked && rowShows(unlinked.c, v, windowed, true) && (!needle || hit(unlinked.name))) list.push({ key: UNATTRIBUTED, a: unlinked });
    return list;
  };
  const entries = entriesFor(view);
  // Why a number can look too small, or a QR code is missing: under the table and in the report.
  const gapsFor = (v: View): string[] => {
    if (!extras) return [];
    const out: string[] = [];
    if (level === "qr" && !needle) {
      // A coordinator from elsewhere brings only its jobs into a picked district, so its codes cannot bring job seekers here.
      const codes = extras.qrs.filter(q => (!pageIds || (q.coordinatorId && pageIds.includes(q.coordinatorId))) && (v === "provider" || !placedArea || (!!q.coordinatorId && keep.has(q.coordinatorId)))), shown = new Set(entriesFor(v).map(e => e.key));
      const idle = codes.filter(q => !shown.has(q.id)).length;
      if (!codes.length) out.push(`${coord?.name ?? org?.name ?? baseLabel} has no QR codes, so nobody here could join through one.`);
      else if (idle) out.push(`${fmt(idle)} of ${fmt(codes.length)} QR code${codes.length === 1 ? "" : "s"} brought no ${v === "provider" ? "MSMEs or job posts" : "job seekers"} for these filters, so ${idle === 1 ? "it is" : "they are"} not listed.`);
    }
    return out;
  };
  // Most bot call and self sign-ups name no coordinator, so a picked district cannot show them: say how many, and how they joined.
  const leftOut = (v: View): string | null => {
    const u = scopeKind === "district" && area !== "all" && !scopeIds ? rawExtras?.arms[UNATTRIBUTED] : undefined, of = (c: ArmCounts) => v === "provider" ? c.employers.joined : c.seekers.signedUp, left = u ? of(u) : 0;
    if (!left || !rawExtras) return null;
    const how = byWay(rawExtras.qrArms[UNATTRIBUTED] ?? {}).filter(w => of(w.c)).map(w => `${w.name.toLowerCase().replace("qr", "QR")} ${fmt(of(w.c))}`).join(", ");
    return `${fmt(left)} ${v === "provider" ? `MSME${left === 1 ? "" : "s"}` : left === 1 ? "person" : "people"} who joined in this period ${left === 1 ? "has" : "have"} no coordinator on record, so no district${how ? ` (${how})` : ""}. They count only under All UP, not here.${v === "provider" && place ? " Job posts they placed here do count here." : ""}`;
  };
  // Where you are, once: area (a picker on UP) › organisation › coordinator. The last one is the current level.
  const picker = instance === "UP" && scopeKind !== "coordinator";
  const crumbs: { label: string; go?: () => void }[] = [];
  crumbs.push({ label: baseLabel, go: org || coord ? () => { setOrg(null); setCoord(null); reset(); } : undefined });
  if (org) crumbs.push({ label: org.name, go: coord ? () => { setCoord(null); reset(); } : undefined });
  if (coord) crumbs.push({ label: coord.name });
  const back = crumbs.length > 1 ? crumbs[crumbs.length - 2].go : undefined;
  // Not while the first read of counts is in flight, when QR rows are still empty.
  const noEntries = entries.length === 0 && !extrasQ.isPending && !live.loading;
  const findLabel = level === "qr" ? "Find a QR code" : level === "district" ? "Find a district" : level === "coord" ? "Find a coordinator" : "Find an organisation";
  const emptyText = needle ? `Nothing matches “${find.trim()}”.` : `Nothing to show for ${scopeLabel} · ${periodLabel}.`;
  const activeCount = Number(!!needle) + Number(filters.time !== "last_15_days" && (filters.time !== "custom" || !!custom.from || !!custom.to)) + Number(source !== "all") + Number(area !== "all") + Number(!!org) + Number(!!coord);
  const vals = view === "provider" ? providerVals : seekerVals;
  // One report for the whole page: both tables at the current level and Top jobs, with every filter on the page applied.
  const SOURCE_LABEL: Record<typeof source, string> = { all: "All", voice: "Bot call", qr: "QR scan", bulk: "Bulk upload", self: "Signed up themselves" };
  // Top jobs that failed to load must not block the report: it then goes without them, and says so.
  const topFailed = !!topIds && topQ.isError && !topQ.data;
  const reportReady = !!extras && !extrasQ.isPlaceholderData && (!!top || topFailed) && allNames;
  const [exporting, setExporting] = useState(false);
  // Shown on the page and in the report alike.
  const showZones = instance === "UP" && area === "Ghaziabad";
  const zoneGap = showZones && top?.zones ? zoneGapText(shownTotal, top.zones) : null;
  const unlinkedShown = scopeKind === "district" && area === "all" && !scopeIds ? extras?.arms[UNATTRIBUTED] : undefined;
  const exportReport = async () => {
    if (exporting || !extras) return;
    const side = (v: View) => reportSide(v, shownTotal, shownPrev, unlinkedShown, entriesFor(v).map(e => ({ name: e.a.name, c: e.a.c, split: splitCols ? splitOf(waysOf(e.a)) : undefined })), splitCols ? splitOf(ways) : undefined, ways);
    const readAt = extras.readAt || Date.now();
    // The real dates behind "Last 15 days"; an open period ends when the numbers were read.
    const dates = scope.from ? fmtWindow({ from: istDateKey(Date.parse(scope.from)), to: istDateKey(scope.to ? Date.parse(scope.to) - 1 : readAt) }) : periodLabel;
    const period = filters.time === "custom" || dates === periodLabel ? dates : `${periodLabel} (${dates})`;
    setExporting(true);
    try {
      await saveXlsx(buildReport({
        title, scope: scopeLabel, period, level: LEVEL_LABEL[level], days, find: needle ? find.trim() : undefined,
        covers: [["Area", scopeLabel], ["Period", period], ["Job seekers joined through", SOURCE_LABEL[source]], ["Tables split by", LEVEL_LABEL[level]], ...(needle ? [["Tables show only names with", find.trim()] as [string, string]] : []), ["Numbers read", `${fmtDay(istDateKey(readAt))}, ${readTime(readAt)} IST, from Blue Dots`]],
        notes: [...(days ? [DEFINE.delta] : []), ...(level === "qr" ? [DEFINE.noQr] : []), ...new Set([...gapsFor("provider"), ...gapsFor("seeker")]), ...[leftOut("provider"), leftOut("seeker")].filter((t): t is string => !!t), ...[topGapText(top?.topGap), zoneGap, topFailed ? "Top jobs could not be read, so this report has no Top jobs." : null].filter((t): t is string => !!t), ...(extras.coverage ? [coverageText(extras.coverage)] : [])],
        sides: [side("provider"), side("seeker")],
        top: top?.topJobs ?? [], zones: showZones && top?.zones ? { rows: top.zones, top: top.zoneTop ?? {} } : undefined,
      }), `${title.replace("&", "and")} report, ${scopeLabel}, ${dates}.xlsx`.replace(/[\\/:*?"<>|·]+/g, " ").replace(/\s+/g, " "));
    } catch (e) {
      console.error("report download failed", e);
      toast.error("The report could not be made. Try again.");
    } finally {
      setExporting(false);
    }
  };

  const tableNote = live.isError || (!live.loading && !live.available)
    ? <SectionError text={live.error instanceof Error && live.error.message ? "Couldn't load organisation names." : "Couldn't load organisation names."} retry={live.retry} />
    : live.loading && !orgs.length ? <div className="space-y-2 p-4" aria-label="Loading breakdown"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-4/5" /></div>
    : null;
  // Jobs never depend on how job seekers joined, so that filter is off on the Jobs tab.
  const jobsTab = !pilot && !roles && view === "provider";
  const sizeBtn = "h-11 md:h-9";
  // Organisation and coordinator from the bar, the same pick as clicking a table row.
  const coordOptions: [string, string][] = org ? (live.orgs.find(o => o.id === org.id)?.coordinators ?? []).filter(c => inArea(c, org.name)).map(c => [c.id, c.name]) : areaCoords.map(c => [c.id, c.name]);
  const orgPick = scopeKind === "district" && (orgs.length > 1 || org) ? <PickMenu label="Organisation" value={org?.id ?? "all"} allLabel="All" options={orgs.map(o => [o.id, o.name])} onPick={(id, name) => { if (id === "all") { setOrg(null); setCoord(null); reset(); } else goOrg({ id, name }); }} /> : null;
  const coordPick = scopeKind !== "coordinator" && (coordOptions.length > 1 || coord) ? <PickMenu label="Coordinator" value={coord?.id ?? "all"} allLabel="All" options={coordOptions} onPick={id => { if (id === "all") { setCoord(null); reset(); } else goCoord({ id, name: areaCoords.find(c => c.id === id)?.short ?? id }); }} /> : null;
  const topJobs = (title?: string) => <TopJobsSection title={title} data={top?.topJobs} gap={top?.topGap} zoneGap={zoneGap} zones={top?.zones} zoneTop={top?.zoneTop} showZones={showZones} loading={topIds ? topQ.isPending : extrasQ.isPending || extrasQ.isPlaceholderData} error={topIds ? topQ.isError || namesFailed || (extrasQ.isError && !extras) : extrasQ.isError} retry={namesFailed ? live.retry : topIds && extras ? () => void topQ.refetch() : refreshAll} periodLabel={periodLabel} note={[scopeLabel !== baseLabel || area !== "all" ? `Covers ${scopeLabel} only.` : "", source !== "all" ? "Joined through changes the job seekers, not the vacancies." : ""].filter(Boolean).join(" ")} />;
  const headline = (v: View) => <Headline view={v} today={P && (v === "provider"
        ? <p className="mt-1 text-[11px] text-muted-foreground sm:text-xs"><NumButton n={P.openings} metric="openPosts" title="Vacancies open today" onOpen={openPage} className="font-medium text-foreground" /> {P.openings === 1 ? "vacancy" : "vacancies"} open <span className="whitespace-nowrap">today <Tip text={DEFINE.openPostsToday} /></span></p>
        : <p className="mt-1 text-[11px] text-muted-foreground sm:text-xs"><NumButton n={shownTotal!.open.livePeople} metric="openProfiles" title="All live job seekers today" onOpen={openPage} className="font-medium text-foreground" /> live job {shownTotal!.open.livePeople === 1 ? "seeker" : "seekers"} today <span className="whitespace-nowrap">in all <Tip text={DEFINE.openProfilesToday} /></span></p>)} total={shownTotal} prev={shownPrev} days={days} unlinked={unlinkedShown} failed={(extrasQ.isError && !extras) || namesFailed} onOpen={openPage} />;
  // Percent cells: red under 50% for every login but the pilot, whose page keeps red for falling numbers.
  const shownVals: typeof vals = (...args) => { const out = vals(...args); return pilot ? out.map(v => v.pct ? { ...v, tone: undefined } : v) : out; };
  const breakdown = <>
    <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-base font-semibold">{VIEW_LABEL[view]} by {levelWord(level)}</h2>
          <Button variant="link" size="sm" className={cn(sizeBtn, "px-1 text-xs")} aria-pressed={more} onClick={() => toggleMore(!more)}>{more ? "Show fewer details" : "Show more details"}</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {allowed.length > 1 && <div role="group" aria-label="Break down by" className="inline-flex rounded-lg bg-muted p-0.5">
            {allowed.map(l => <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(l)} className={cn("min-h-11 rounded-md px-3 text-xs font-semibold md:min-h-8", level === l ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{LEVEL_LABEL[l]}</button>)}
          </div>}
          <label className="relative inline-flex w-full items-center sm:w-auto"><Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted-foreground" /><Input value={find} onChange={e => setFind(e.target.value)} placeholder={findLabel} aria-label={findLabel} className="h-11 w-full pl-7 text-base sm:h-9 sm:w-64 sm:text-xs" /></label>
        </div>
        {tableNote ? <div className="rounded-md border bg-card">{tableNote}</div> :
          <div className={cn(pilot ? "overflow-x-auto rounded-xl border bg-card" : "max-h-[70vh] overflow-auto rounded-md border bg-card", extrasQ.isFetching && "opacity-60 transition-opacity")}>
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-20 bg-muted text-xs text-muted-foreground"><tr>
                <th scope="col" className="sticky left-0 z-10 bg-muted px-3 py-2 text-left font-medium">{LEVEL_LABEL[level]}</th>
                {shownVals(undefined, more, splitCols ? {} : undefined).map(v => <Head key={v.label} label={v.label} help={v.help} hl={v.key} />)}
                {level === "qr" && <th scope="col" className="px-3 py-2"><span className="sr-only">QR code</span></th>}
              </tr></thead>
              <tbody>
                <tr className="border-t bg-muted font-semibold"><td className="sticky left-0 z-10 bg-muted px-3 py-2.5">Total</td>{shownVals(shownTotal, more, splitCols ? splitOf(ways) : undefined).map(v => <Num key={v.label} v={v} onOpen={v.part ? openPart(v.part, "Total", ways, pageIds) : openPage} />)}{level === "qr" && <td />}</tr>
                {entries.map(e => { const w = splitCols ? waysOf(e.a) : undefined; return <tr key={e.key} className="border-t hover:bg-muted/30">
                  <td className="sticky left-0 z-10 min-w-[7.5rem] bg-card px-3 py-2.5 md:min-w-[12rem]">{e.onDrill ? <button type="button" onClick={e.onDrill} className={cn("min-h-11 text-left font-semibold underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-current md:min-h-0", keyN(view, e.a.c) ? "text-primary" : "text-muted-foreground")}>{e.a.name}</button> : <span className={cn("font-medium", !keyN(view, e.a.c) && "text-muted-foreground")}>{e.a.name}</span>}{e.a.why && <p className="mt-0.5 max-w-xs text-xs font-normal text-muted-foreground">{e.a.why}</p>}</td>
                  {shownVals(e.a.c, more, w && splitOf(w)).map(v => <Num key={v.label} v={v} onOpen={v.part ? openPart(v.part, e.a.name, w, e.a.ids, e.a.place ?? place) : openFor(e.a.name, e.a.ids, level === "qr", e.a.place ?? place)} />)}
                  {level === "qr" && <td className="px-3 py-1.5 text-right">{e.qrCoord && <QrButton instance={instance} coordId={e.qrCoord} linkId={e.key} title={e.a.name} />}</td>}
                </tr>; })}
                {noEntries && <tr><td colSpan={shownVals(undefined, more, splitCols ? {} : undefined).length + 1 + Number(level === "qr")} className="px-3 py-6 text-center text-muted-foreground">{emptyText}</td></tr>}
              </tbody>
            </table>
          </div>}
        {gapsFor(view).map(t => <p key={t} className="text-xs text-muted-foreground">{t}</p>)}
        <p className="text-xs text-muted-foreground">{level === "qr" ? "Press QR to see, copy or download a code." : `Click ${level === "org" ? "an" : "a"} ${levelWord(level)} name to look inside it.`} Click any underlined number to see the people or jobs behind it, or a % to see how it is worked out.</p>
      </div>
  </>;
  const about = <>
    {/* How to read the page and what it counts, out of the way until asked for. */}
    <details className="border-t text-xs leading-relaxed text-muted-foreground">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium text-foreground md:min-h-9">About these numbers</summary>
      <div className="space-y-2 pb-3">
        {!roles && <p>{level === "qr" ? `QR rows count the people and MSMEs who signed up through each QR link. ${DEFINE.noQr} Press QR to see, copy or download the code.` : "The counts in the rows add up to the Total; percentages are worked out per row. " + `Click ${level === "org" ? "an" : "a"} ${levelWord(level)} to see what is under it. Click a number to see the records behind it.`}</p>}
        <p>{readTime(extras?.readAt) ? `Read ${readTime(extras?.readAt)} IST from Blue Dots. ` : ""}{extras?.coverage ? coverageText(extras.coverage) : ""}</p>
      </div>
    </details>
    <NumberDrawer spec={drawer} onClose={() => setDrawer(null)} instance={instance} scope={scope} names={drawerNames} areaLabel={scopeLabel} periodLabel={periodLabel} sourceLabel={source === "all" ? undefined : SOURCE_LABEL[source]} readAt={extras?.readAt} />
  </>;
  const clearAll = () => { setFilters({ time: "last_15_days" }); setCustom({ from: "", to: "" }); setSource("all"); setArea("all"); setFind(""); setOrg(null); setCoord(null); reset(); };
  const reportBtn = <Button variant="outline" size="sm" className={cn(sizeBtn, "min-w-11")} onClick={() => void exportReport()} disabled={!reportReady || exporting} title={reportReady ? "Excel report: summary, both tables and Top jobs, with the filters applied" : "Ready once all the numbers and names have loaded"}>{exporting ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none sm:mr-2" /> : <FileDown className="h-4 w-4 sm:mr-2" />}<span className="sr-only sm:not-sr-only">{exporting ? "Preparing…" : "Download report"}</span></Button>;
  const periodPick = <span className="inline-flex items-center gap-2"><PeriodPicker value={filters.time} periods={PERIODS.filter((p): p is [Exclude<Filters["time"], "custom">, string] => p[0] !== "custom")} custom={custom} label={periodLabel} today={currentIstDate} active={filters.time !== "last_15_days"} onPeriod={t => setFilters({ time: t })} onCustom={r => { setCustom(r); setFilters({ time: "custom" }); }} /><Tip text={DEFINE.period} className="max-md:mx-2" /></span>;
  const crumbNav = crumbs.length > 1 && <nav aria-label="Where you are" className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-base font-semibold">
    {back && <Button variant="outline" size="sm" className={cn(sizeBtn, "mr-2")} onClick={back}><ChevronLeft className="mr-1 h-4 w-4" />Back</Button>}
    {crumbs.map((c, i) => <Fragment key={i}>{i > 0 && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}{c.go ? <button type="button" onClick={c.go} className="min-h-11 font-medium text-primary hover:underline md:min-h-0">{c.label}</button> : <span aria-current="page">{c.label}</span>}</Fragment>)}
  </nav>;

  if (pilot) {
    const lines = shownTotal ? glance(shownTotal, top?.topJobs, periodLabel) : [];
    // Nothing joined and no jobs for the filters picked: say so once, with a way back.
    const empty = !!shownTotal && activeCount > 0 && !shownTotal.seekers.signedUp && !shownTotal.employers.joined && !shownTotal.posts.periodLive;
    // A picked organisation or coordinator shows as a chip; the X takes it away.
    const chip = (label: string, name: string, remove: () => void) => <span className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 pl-2.5 text-[13px] md:min-h-9"><span className="text-xs text-primary/80">{label}</span><span className="max-w-[12rem] truncate">{name}</span><button type="button" aria-label={`Remove ${label}: ${name}`} onClick={remove} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-r-lg hover:bg-primary/15 md:min-h-9 md:min-w-9"><X className="h-3.5 w-3.5" aria-hidden /></button></span>;
    return <ExplainContext.Provider value><TooltipProvider delayDuration={150}><FailedCtx.Provider value={extrasQ.isError && !extras}><QrStatsCtx.Provider value={extras?.qrStats}><section className="space-y-6">
      <PageHeader title={title} purpose={`How many people and jobs joined in ${scopeLabel}, and whether they match by job role.`} actions={reportBtn} toolbar={<div className="flex flex-wrap items-center gap-2">
        {stateMenu}
        {picker && <>{scopeKind !== "district" && scopeName && <span className="text-sm font-medium">{scopeName}</span>}<FilterMenu label="Area" value={area} options={areaOptions} onValueChange={goArea} /><Tip text={DEFINE.area} className="max-md:mx-2" /></>}
        {periodPick}
        <span className="inline-flex items-center gap-2"><FilterMenu label="Joined through" value={source} options={Object.entries(SOURCE_LABEL) as [typeof source, string][]} onValueChange={setSource} active={source !== "all"} note="Changes job seeker numbers only" /><Tip text={DEFINE.source} className="max-md:mx-2" /></span>
        {org && chip("Organisation", org.name, () => { setOrg(null); setCoord(null); reset(); })}
        {coord && chip("Coordinator", coord.name, () => { setCoord(null); reset(); })}
        <span className="flex-1" />
        {activeCount > 0 && <Button variant="ghost" size="sm" className={cn(sizeBtn, "text-xs text-muted-foreground")} onClick={clearAll}><X className="mr-1 h-3 w-3" />Clear ({activeCount})</Button>}
      </div>} />

      <p aria-live="polite" className="sr-only">{extrasQ.isFetching ? "Updating…" : ""}</p>
      {extrasQ.isError && <Alert variant="destructive"><AlertDescription>{extras ? "Couldn't refresh; showing earlier numbers" : "Couldn't load the counts"}. <button type="button" className="min-h-11 px-1 font-medium underline md:min-h-0" onClick={refreshAll}>Try again</button></AlertDescription></Alert>}

      {/* The answer first, in words, then the four numbers it rests on. */}
      <div className={cn("space-y-4", extrasQ.isPlaceholderData && "opacity-60 transition-opacity")}>
        {empty ? <NoDataState reason="no_results" onClearFilters={clearAll} /> : <>{lines.length > 0 && <ul className="space-y-1 text-base leading-relaxed">{lines.map(l => <li key={l}>{l}</li>)}</ul>}
        <PilotTiles total={shownTotal} prev={shownPrev} days={days} unlinked={unlinkedShown} failed={(extrasQ.isError && !extras) || namesFailed} onOpen={openPage} /></>}
      </div>

      {topJobs("Job roles")}

      <Collapsible open={moreOpen} onOpenChange={setMoreOpen} className="space-y-4 border-t pt-4">
        <h2><CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2 text-left text-lg font-semibold"><ChevronRight aria-hidden className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", moreOpen && "rotate-90")} />More detail</CollapsibleTrigger></h2>
        <CollapsibleContent className="space-y-4">
          <div role="group" aria-label="Show" className="inline-flex rounded-lg bg-muted p-0.5">
            {([["seeker", "Job seekers"], ["provider", "Jobs"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={cn("min-h-11 rounded-md px-3 text-sm font-semibold md:min-h-9", view === k ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}
          </div>
          {ways && <div className={cn(extrasQ.isPlaceholderData && "opacity-60 transition-opacity")}><WaysTable ways={ways} view={view} open={w => openFor(w.name, w.keys, true)} note={leftOut(view)} /></div>}
          {crumbNav}
          {breakdown}
        </CollapsibleContent>
      </Collapsible>
      {about}
    </section></QrStatsCtx.Provider></FailedCtx.Provider></TooltipProvider></ExplainContext.Provider>;
  }

  return <TooltipProvider delayDuration={150}><FailedCtx.Provider value={extrasQ.isError && !extras}><QrStatsCtx.Provider value={extras?.qrStats}><section className="space-y-5">
    {/* Header: the page, what it shows, and the report. */}
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div className="mr-auto min-w-0">
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        <p className="mt-0.5 line-clamp-2 break-words text-sm text-muted-foreground">{scopeLabel} · {periodLabel}</p>
      </div>
      <Button variant="outline" size="sm" className={cn(sizeBtn, "min-w-11")} onClick={() => void exportReport()} disabled={!reportReady || exporting} title={reportReady ? "Excel report: summary, both tables and Top jobs, with the filters below applied" : "Ready once all the numbers and names have loaded"}>{exporting ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none sm:mr-2" /> : <FileDown className="h-4 w-4 sm:mr-2" />}<span className="sr-only sm:not-sr-only">{exporting ? "Preparing…" : "Download report"}</span></Button>
    </div>

    {/* Filters: which area, which period, how people joined. Everything below follows them. */}
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {stateMenu}
        {picker && <>{scopeKind !== "district" && scopeName && <span className="text-sm font-medium">{scopeName}</span>}<FilterMenu label="Area" value={area} options={areaOptions} onValueChange={goArea} /><Tip text={DEFINE.area} className="max-md:mx-2" /></>}
        <span className="inline-flex items-center gap-2"><PeriodPicker value={filters.time} periods={PERIODS.filter((p): p is [Exclude<Filters["time"], "custom">, string] => p[0] !== "custom")} custom={custom} label={periodLabel} today={currentIstDate} active={filters.time !== "last_15_days"} onPeriod={t => setFilters({ time: t })} onCustom={r => { setCustom(r); setFilters({ time: "custom" }); }} /><Tip text={DEFINE.period} className="max-md:mx-2" /></span>
        {orgPick}{coordPick}
        <span className="inline-flex items-center gap-2"><FilterMenu label="Joined through" value={source} options={Object.entries(SOURCE_LABEL) as [typeof source, string][]} onValueChange={setSource} active={source !== "all" && !jobsTab} disabled={jobsTab} note="Changes job seeker numbers only; open Job seekers or Top jobs to use it" />{jobsTab && <span className="text-xs text-muted-foreground">Job seekers only</span>}<Tip text={DEFINE.source} className="max-md:mx-2" /></span>
        <span className="flex-1" />
        {activeCount > 0 && <Button variant="ghost" size="sm" className={cn(sizeBtn, "text-xs text-muted-foreground")} onClick={() => { setFilters({ time: "last_15_days" }); setCustom({ from: "", to: "" }); setSource("all"); setArea("all"); setFind(""); }}><X className="mr-1 h-3 w-3" />Clear ({activeCount})</Button>}
      </div>
    </div>

    {/* The three windows. The filters above act on all of them. */}
    <Tabs value={roles ? "roles" : view} onValueChange={k => { if (k === "roles") setRoles(true); else { setRoles(false); setView(k as View); } }}>
      <TabsList aria-label="What to show" className="flex h-auto w-full justify-start gap-6 rounded-none border-b bg-transparent p-0">
        {([["provider", "Jobs"], ["seeker", "Job seekers"], ["roles", "Top jobs"]] as const).map(([k, l]) => <TabsTrigger key={k} value={k} className="-mb-px min-h-11 rounded-none border-b-2 border-transparent px-0 py-0 text-base font-semibold text-muted-foreground hover:text-foreground focus-visible:ring-offset-0 data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">{l}</TabsTrigger>)}
      </TabsList>
    </Tabs>

    {/* Where you are, only after clicking into an organisation or coordinator. */}
    {crumbs.length > 1 && <nav aria-label="Where you are" className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-base font-semibold">
      {back && <Button variant="outline" size="sm" className={cn(sizeBtn, "mr-2")} onClick={back}><ChevronLeft className="mr-1 h-4 w-4" />Back</Button>}
      {crumbs.map((c, i) => <Fragment key={i}>{i > 0 && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}{c.go ? <button type="button" onClick={c.go} className="min-h-11 font-medium text-primary hover:underline md:min-h-0">{c.label}</button> : <span aria-current="page">{c.label}</span>}</Fragment>)}
    </nav>}

    {extrasQ.isError && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{extras ? "Couldn't refresh; showing earlier numbers" : "Couldn't load the counts"}. <button type="button" className="min-h-11 px-1 font-medium underline md:min-h-0" onClick={refreshAll}>Try again</button></p>}

    {roles ? topJobs() : <>
    <div className={cn(extrasQ.isPlaceholderData && "opacity-60 transition-opacity")}>
      {headline(view)}
    </div>
    {ways && <div className={cn(extrasQ.isPlaceholderData && "opacity-60 transition-opacity")}><WaysTable ways={ways} view={view} open={w => openFor(w.name, w.keys, true)} note={leftOut(view)} /></div>}

    {breakdown}
    </>}
    {about}
  </section></QrStatsCtx.Provider></FailedCtx.Provider></TooltipProvider>;
}
