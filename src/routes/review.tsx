import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Search, Layers } from "lucide-react";
import { toast } from "sonner";
import { useProgram } from "@/programs/context";
import { useAuth } from "@/auth/context";
import { isDistrictReadOnly } from "@/auth/permissions";
import { useReviewCalls, useReviewCallsByIds, useReviewMap } from "@/programs/useProgramAggregates";
import { buildStatusMap, getReviewKey, type ReviewCall } from "@/lib/review-ui";
import { CallCard } from "@/components/review/CallCard";
import { ErrorState } from "@/components/EmptyState";
import { NON_REVIEWABLE_OUTCOMES } from "@/lib/review-outcomes";
import { PageHeader } from "@/components/explain/PageHeader";
import { TermLabel } from "@/components/explain/TermLabel";
import { useExplain } from "@/components/explain/ExplainContext";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/review")({
  head: () => ({ meta: [
    { title: "Call Review | Blue Dots Dashboard" },
    { name: "description", content: "Browse Blue Dots call recordings, transcripts and existing reviews." },
    { property: "og:title", content: "Call Review | Blue Dots Dashboard" },
    { property: "og:description", content: "Browse Blue Dots call recordings, transcripts and existing reviews." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  validateSearch: (s: Record<string, unknown>) => ({ prefill: typeof s.prefill === "string" ? s.prefill : undefined }),
  component: ReviewHub,
});


const DURATION_OPTIONS = ["All", "< 30s", "30s – 1m", "1 – 2m", "2 – 5m", "> 5m"];
const INTENT_OPTIONS = ["All", "High Intent Score", "Low Intent Score"];
const CHANNEL_OPTIONS = ["All", "Outbound", "Inbound"];
const FILTER_KEY = "review_filters_v1"; // per dataset: `${FILTER_KEY}_${dataset}`
const BULK_KEY = "bulk_review_queue";

type Tab = "all" | "pending" | "reviewed";
interface Filters {
  day: string; date: string[]; campaign: string; lang: string; city: string;
  outcome: string; duration: string; intent: string; dropReason: string;
  channel: string; tab: Tab; search: string;
}
const DEFAULT_FILTERS: Filters = {
  day: "All", date: [], campaign: "All", lang: "All", city: "All",
  outcome: "All", duration: "All", intent: "All", dropReason: "All",
  channel: "All", tab: "pending", search: "",
};

function parseIst(s: string): number {
  if (!s) return 0;
  const m = String(s).replace(/\s*IST\s*$/i, "").trim();
  // A date-only value (list rows fall back to campaign_date) means start of day IST.
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(m) ? m + "T00:00:00+05:30" : m.includes("T") ? m + "+05:30" : m.replace(" ", "T") + "+05:30");
  const t = d.getTime();
  return isFinite(t) ? t : 0;
}
function dayNum(s: string): number {
  const m = String(s).match(/(\d+)\s*$/);
  return m ? Number(m[1]) : 0;
}
function distinct(arr: string[]): string[] {
  return Array.from(new Set(arr.filter((x) => x && x.trim())));
}
function durationBucket(sec: number, bucket: string): boolean {
  if (bucket === "All") return true;
  if (bucket === "< 30s") return sec < 30;
  if (bucket === "30s – 1m") return sec >= 30 && sec < 60;
  if (bucket === "1 – 2m") return sec >= 60 && sec < 120;
  if (bucket === "2 – 5m") return sec >= 120 && sec < 300;
  if (bucket === "> 5m") return sec >= 300;
  return true;
}

function SelectFilter({ value, onChange, options, placeholder }: { value: string; onChange: (v: string) => void; options: string[]; placeholder: string }) {
  return (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger className="h-9 w-full">
      <span className="truncate text-sm">
        <span className="text-muted-foreground">{placeholder}: </span>
        <span className="font-medium text-foreground">{value}</span>
      </span>
    </SelectTrigger>
    <SelectContent>
      {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
    </SelectContent>
  </Select>
);
}

function StatCard({ label, value, tone }: { label: React.ReactNode; value: number | string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className={cn("mt-1 text-3xl font-semibold tabular-nums", tone)}>{typeof value === "number" ? value.toLocaleString("en-IN") : value}</div>
    </div>
  );
}

function ReviewHub() {
  const explain = useExplain();
  const { programId } = useProgram();
  const { session } = useAuth();
  const voicera = session?.role === "voicera";
  const dataset = voicera ? "kkb" : programId;
  const scope = voicera ? { cityCampaign: "Hubli-Dharwad", dateFrom: "2026-12-02" } : {};
  const email = session?.email;
  const navigate = useNavigate();

  const search = Route.useSearch();
  const [cohortIds, setCohortIds] = useState<string[] | null>(null);
  const [cohortReady, setCohortReady] = useState(false);
  const useTargeted = !!cohortIds && cohortIds.length > 0 && cohortIds.length <= 5000;
  const fullQuery = useReviewCalls(dataset, { enabled: cohortReady && !useTargeted, ...scope });
  const targetedQuery = useReviewCallsByIds(dataset, cohortIds ?? [], { enabled: useTargeted, ...scope });
  const mapQuery = useReviewMap();
  const calls: ReviewCall[] | null = ((useTargeted ? targetedQuery.data : fullQuery.data) ?? null) as ReviewCall[] | null;

  const statusMap = useMemo(() => {
    if (!mapQuery.data) return null;
    return buildStatusMap(mapQuery.data, email);
  }, [mapQuery.data, email]);

  const pageKey = `${FILTER_KEY}_${dataset}_page`;
  const [page, setPage] = useState(() => {
    if (typeof window === "undefined") return 1;
    return Math.max(1, Number(window.sessionStorage.getItem(pageKey)) || 1);
  });
  useEffect(() => {
    try { window.sessionStorage.setItem(pageKey, String(page)); } catch { /* ignore */ }
  }, [page, pageKey]);
  const PAGE_SIZE = 20;
  const [filters, setFilters] = useState<Filters>(() => {
    if (typeof window === "undefined") return DEFAULT_FILTERS;
    try {
      const raw = window.sessionStorage.getItem(`${FILTER_KEY}_${dataset}`);
      if (raw) return { ...DEFAULT_FILTERS, ...JSON.parse(raw) };
    } catch { /* ignore */ }
    return DEFAULT_FILTERS;
  });
  useEffect(() => {
    try { window.sessionStorage.setItem(`${FILTER_KEY}_${dataset}`, JSON.stringify(filters)); } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);
  // Program switch: load that program's own saved filters, so KKB values never empty the DKB list.
  const prevDataset = useRef(dataset);
  useEffect(() => {
    if (prevDataset.current === dataset) return;
    prevDataset.current = dataset;
    let next = DEFAULT_FILTERS;
    try {
      const raw = window.sessionStorage.getItem(`${FILTER_KEY}_${dataset}`);
      if (raw) next = { ...DEFAULT_FILTERS, ...JSON.parse(raw) };
    } catch { /* ignore */ }
    setFilters(next);
    setCohortIds(null);
  }, [dataset]);
  // Clearing the search box releases a prefilled cohort.
  useEffect(() => { if (!filters.search.trim()) setCohortIds(null); }, [filters.search]);
  // Reset to page 1 only when filters change after mount, so returning from a call keeps the page.
  const filtersMounted = useRef(false);
  useEffect(() => {
    if (!filtersMounted.current) { filtersMounted.current = true; return; }
    setPage(1);
  }, [filters]);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    try {
      const ids = window.sessionStorage.getItem("review_prefill_ids") || search.prefill || "";
      const parsed = Array.from(new Set(ids.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean)));
      if (parsed.length > 0) setCohortIds(parsed);
      if (ids) {
        setFilters((f) => ({ ...f, search: ids, tab: "all" }));
        window.sessionStorage.removeItem("review_prefill_ids");
      }
    } catch { /* ignore */ }
    setCohortReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const baseSet = useMemo(() => {
    return (calls ?? []).filter((c) => !NON_REVIEWABLE_OUTCOMES.has(String(c.call_outcome || "").trim().toLowerCase()));
  }, [calls]);

  // Options come from reviewable calls only, so every listed value can match.
  const options = useMemo(() => {
    const list = baseSet;
    const days = distinct(list.map((c) => c.campaign_day)).sort((a, b) => dayNum(b) - dayNum(a));
    const dates = distinct(list.map((c) => c.campaign_date)).sort();
    const campaigns = distinct(list.map((c) => c.campaign_type)).sort();
    const langs = distinct(list.map((c) => c.language)).sort();
    const cities = distinct(list.map((c) => c.city_campaign)).sort();
    const drops = distinct(list.map((c) => c.drop_reason)).sort();
    const outcomes = distinct(list.map((c) => c.call_outcome)).sort();
    return { days, dates, campaigns, langs, cities, drops, outcomes };
  }, [baseSet]);

  // Drop saved values that no longer exist in the loaded data (stale session filters, removed date control).
  useEffect(() => {
    if (!calls || useTargeted) return;
    setFilters((f) => {
      const keep = (v: string, list: string[]) => (v === "All" || list.includes(v) ? v : "All");
      const next: Filters = {
        ...f,
        day: keep(f.day, options.days),
        date: f.date.filter((d) => options.dates.includes(d)),
        campaign: keep(f.campaign, options.campaigns),
        lang: keep(f.lang, options.langs),
        city: keep(f.city, options.cities),
        outcome: keep(f.outcome, options.outcomes),
        dropReason: keep(f.dropReason, options.drops),
      };
      return JSON.stringify(next) === JSON.stringify(f) ? f : next;
    });
  }, [calls, options, useTargeted]);

  const searchTokens = useMemo(() =>
    filters.search.toLowerCase().split(/[\s,;\n\r\t]+/).filter(Boolean)
  , [filters.search]);

  // Every filter except the Pending/Reviewed tab. Stats use this so the cards follow the filters.
  const preTab = useMemo(() => baseSet.filter((c) => {
    if (!voicera && filters.day !== "All" && c.campaign_day !== filters.day) return false;
    if (!voicera && filters.date.length > 0 && !filters.date.includes(c.campaign_date)) return false;
    if (filters.campaign !== "All" && c.campaign_type !== filters.campaign) return false;
    if (filters.lang !== "All" && c.language !== filters.lang) return false;
    if (!voicera && filters.city !== "All" && c.city_campaign !== filters.city) return false;
    if (filters.outcome !== "All" && c.call_outcome !== filters.outcome) return false;
    if (filters.dropReason !== "All" && c.drop_reason !== filters.dropReason) return false;
    if (dataset === "kkb" && filters.channel !== "All" && String(c.channel || "outbound").toLowerCase() !== filters.channel.toLowerCase()) return false;
    if (filters.duration !== "All") {
      // Missing duration is unknown, not 0 seconds.
      if (String(c.call_duration_seconds ?? "").trim() === "") return false;
      if (!durationBucket(Number(c.call_duration_seconds) || 0, filters.duration)) return false;
    }
    if (filters.intent !== "All") {
      if (String(c.intent_score ?? "").trim() === "") return false;
      const score = Number(c.intent_score);
      if (!isFinite(score)) return false;
      if (filters.intent === "High Intent Score" && score < 5) return false;
      if (filters.intent === "Low Intent Score" && score >= 5) return false;
    }
    return true;
  }), [baseSet, filters, voicera, dataset]);

  const filtered = useMemo(() => {
    // Call ID / Job ID search is an escape hatch: paste IDs and get exactly
    // those calls, regardless of outcome, review tab, or the other filters.
    if (searchTokens.length > 0) {
      const rows = (calls ?? []).filter((c) => {
        if (NON_REVIEWABLE_OUTCOMES.has(String(c.call_outcome || "").trim().toLowerCase())) return false;
        const cid = String(c.call_id || "").toLowerCase();
        const jid = String(c.job_id || "").toLowerCase();
        return searchTokens.some((t) => (cid && cid.includes(t)) || (jid && jid.includes(t)));
      });
      rows.sort((a, b) => parseIst(b.call_datetime_ist) - parseIst(a.call_datetime_ist));
      return rows;
    }
    const rows = preTab.filter((c) => {
      if (filters.tab !== "all") {
        if (!statusMap) return false;
        const st = statusMap.get(getReviewKey(c));
        const reviewed = !!st?.is_reviewed;
        if (filters.tab === "reviewed" && !reviewed) return false;
        if (filters.tab === "pending" && reviewed) return false;
      }
      return true;
    });
    rows.sort((a, b) => {
      const dd = dayNum(b.campaign_day) - dayNum(a.campaign_day);
      if (dd) return dd;
      const du = (Number(b.call_duration_seconds) || 0) - (Number(a.call_duration_seconds) || 0);
      if (du) return du;
      return parseIst(b.call_datetime_ist) - parseIst(a.call_datetime_ist);
    });
    return rows;
  }, [calls, preTab, filters.tab, searchTokens, statusMap]);

  const searchDiag = useMemo(() => {
    if (searchTokens.length === 0) return null;
    const all = calls ?? [];
    const uniq = Array.from(new Set(searchTokens));
    const notFound: string[] = [];
    const nonReviewable: string[] = [];
    for (const t of uniq) {
      const matches = all.filter((c) => {
        const cid = String(c.call_id || "").toLowerCase();
        const jid = String(c.job_id || "").toLowerCase();
        return (cid && cid.includes(t)) || (jid && jid.includes(t));
      });
      if (matches.length === 0) { notFound.push(t); continue; }
      const anyReviewable = matches.some(
        (c) => !NON_REVIEWABLE_OUTCOMES.has(String(c.call_outcome || "").trim().toLowerCase()),
      );
      if (!anyReviewable) nonReviewable.push(t);
    }
    return { notFound, nonReviewable };
  }, [calls, searchTokens]);

  useEffect(() => {
    if (!searchDiag) { toast.dismiss("review-search-diag"); return; }
    const { notFound, nonReviewable } = searchDiag;
    if (notFound.length === 0 && nonReviewable.length === 0) {
      toast.dismiss("review-search-diag");
      return;
    }
    const fmt = (ids: string[]) => ids.slice(0, 12).join(", ") + (ids.length > 12 ? ` +${ids.length - 12} more` : "");
    const parts: string[] = [];
    if (nonReviewable.length) parts.push(`${nonReviewable.length} not reviewable (no recording): ${fmt(nonReviewable)}`);
    if (notFound.length) parts.push(`${notFound.length} not found in this program: ${fmt(notFound)}`);
    toast.warning("Some Call IDs couldn't be opened for review", {
      id: "review-search-diag",
      description: parts.join(" · "),
      duration: 8000,
    });
  }, [searchDiag]);

  const stats = useMemo(() => {
    let reviewed = 0;
    if (statusMap) {
      for (const c of preTab) {
        if (statusMap.get(getReviewKey(c))?.is_reviewed) reviewed++;
      }
    }
    return { total: preTab.length, reviewed, pending: preTab.length - reviewed };
  }, [preTab, statusMap]);

  const startBulk = () => {
    if (!statusMap) return;
    const pending = filtered
      .filter((c) => !statusMap?.get(getReviewKey(c))?.is_reviewed);
    // Same order as the list on screen, so "Call 1 of N" is the top card.
    // Unique ids: a repeated id would make "next" loop on the same call.
    const ids = [...new Set(pending.map((c) => String(c.call_id || c.job_id || "")).filter(Boolean))];
    if (ids.length === 0) { toast.info("No pending calls in this list to review."); return; }
    try { window.sessionStorage.setItem(BULK_KEY, JSON.stringify(ids)); } catch { /* ignore */ }
    navigate({ to: "/review/$callId", params: { callId: ids[0] }, search: { bulk: "1", ds: dataset } });
  };

  const callsQuery = useTargeted ? targetedQuery : fullQuery;
  if (calls === null && callsQuery.isError) {
    return (
      <ErrorState
        title="Review hub"
        message={`Couldn't load calls: ${callsQuery.error instanceof Error ? callsQuery.error.message : "unknown error"}`}
        onRetry={() => void callsQuery.refetch()}
      />
    );
  }

  if (calls === null) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }


  return (
    <div className="space-y-6">
      <PageHeader title="Review hub" purpose="Listen to bot calls and log quality issues." sources={["snapshot", "app"]} toolbar={
          <p className="text-xs text-muted-foreground">
            {email ? <>Reviewing as <span className="font-medium text-foreground">{email}</span></> : "Not signed in"}
            {" · "}<span className="uppercase">{dataset}</span>
          </p>
      } legacy={
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-2xl font-semibold">Review hub</h1>
            <p className="text-xs text-muted-foreground mt-1">
              {email ? <>Reviewing as <span className="font-medium text-foreground">{email}</span></> : "Not signed in"}
              {" · "}<span className="uppercase">{dataset}</span>
            </p>
          </div>
        </div>
      } />

      {mapQuery.isError && !mapQuery.data && (
        <ErrorState
          title="Review status"
          message="Couldn't load which calls are already reviewed, so Pending and Reviewed counts are unavailable."
          onRetry={() => void mapQuery.refetch()}
        />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard label={explain ? <TermLabel id="review-total" /> : "Total Call Recordings"} value={stats.total} />
        <StatCard label={explain ? <TermLabel id="review-pending" /> : "Pending"} value={statusMap ? stats.pending : "—"} tone="text-amber-600" />
        <StatCard label={explain ? <TermLabel id="review-reviewed" /> : "Reviewed"} value={statusMap ? stats.reviewed : "—"} tone="text-emerald-600" />
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={filters.search}
            onChange={(e) => set("search", e.target.value)}
            placeholder="Search by Call ID — paste multiple separated by spaces, commas, or new lines"
            aria-label="Search by Call ID or Job ID"
            className="pl-9"
          />
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-2">
          {dataset === "kkb" && <SelectFilter value={filters.channel} onChange={(v) => set("channel", v)} options={CHANNEL_OPTIONS} placeholder="Channel" />}
          {!voicera && <SelectFilter value={filters.day} onChange={(v) => set("day", v)} options={["All", ...options.days]} placeholder="Day" />}
          <SelectFilter value={filters.campaign} onChange={(v) => set("campaign", v)} options={["All", ...options.campaigns]} placeholder="Campaign" />
          <SelectFilter value={filters.lang} onChange={(v) => set("lang", v)} options={["All", ...options.langs]} placeholder="Language" />
          {!voicera && <SelectFilter value={filters.city} onChange={(v) => set("city", v)} options={["All", ...options.cities]} placeholder="City" />}
          <SelectFilter value={filters.outcome} onChange={(v) => set("outcome", v)} options={["All", ...options.outcomes]} placeholder="Outcome" />
          <SelectFilter value={filters.duration} onChange={(v) => set("duration", v)} options={DURATION_OPTIONS} placeholder="Duration" />
          <SelectFilter value={filters.intent} onChange={(v) => set("intent", v)} options={INTENT_OPTIONS} placeholder="Intent" />
          <SelectFilter value={filters.dropReason} onChange={(v) => set("dropReason", v)} options={["All", ...options.drops]} placeholder="Drop reason" />
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex rounded-lg bg-muted p-1">
            {(["all", "pending", "reviewed"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={filters.tab === t}
                onClick={() => set("tab", t)}
                className={cn(
                  "px-3 py-1.5 text-xs font-medium rounded-md capitalize transition",
                  filters.tab === t ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {t === "pending" ? "Pending Review" : t}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => { setFilters({ ...DEFAULT_FILTERS, tab: filters.tab }); setCohortIds(null); }}
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Clear filters
          </button>
          {!isDistrictReadOnly(session?.role) && !voicera && <button
            type="button"
            onClick={startBulk}
            // Without the review map every call looks pending, so wait for it.
            disabled={!statusMap}
            title={statusMap ? undefined : "Loading review status…"}
            className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Layers className="h-4 w-4" />
            Bulk Review
          </button>}
        </div>
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-muted/20 py-12 text-center text-sm text-muted-foreground">
            {filters.tab !== "all" && !statusMap && mapQuery.isError
              ? "Review status couldn't load. Retry above, or switch to the All tab."
              : filters.tab !== "all" && !statusMap
                ? <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Loading review status…</span>
                : "No calls match these filters."}
          </div>
        ) : (
          <>
            {filtered.slice((Math.min(page, Math.ceil(filtered.length / PAGE_SIZE)) - 1) * PAGE_SIZE, Math.min(page, Math.ceil(filtered.length / PAGE_SIZE)) * PAGE_SIZE).map((c) => (
              <CallCard
                key={String(c.call_id || c.job_id)}
                call={c}
                reviewStatus={statusMap?.get(getReviewKey(c))}
                dataset={dataset}
              />
            ))}
            {filtered.length > PAGE_SIZE && (() => {
              const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
              const current = Math.min(page, totalPages);
              const start = (current - 1) * PAGE_SIZE + 1;
              const end = Math.min(current * PAGE_SIZE, filtered.length);
              return (
                <div className="flex items-center justify-between gap-3 pt-2 flex-wrap">
                  <div className="text-xs text-muted-foreground">
                    Showing <span className="font-medium text-foreground">{start}–{end}</span> of{" "}
                    <span className="font-medium text-foreground">{filtered.length.toLocaleString("en-IN")}</span>
                  </div>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPage(Math.max(1, current - 1))}
                      disabled={current <= 1}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Previous
                    </button>
                    <span className="px-2 text-xs text-muted-foreground">
                      Page <span className="font-medium text-foreground">{current}</span> of {totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPage(Math.min(totalPages, current + 1))}
                      disabled={current >= totalPages}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Next
                    </button>
                  </div>
                </div>
              );
            })()}
          </>
        )}
      </div>
    </div>
  );
}
