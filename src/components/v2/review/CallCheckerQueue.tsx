import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/auth/context";
import { useProgram } from "@/programs/context";
import { useReviewMap } from "@/programs/useProgramAggregates";
import { fetchReviewCalls } from "@/lib/review.functions";
import { buildStatusMap, getReviewKey } from "@/lib/review-ui";
import { pickNext, queuePages } from "@/lib/v2/review-queue";
import { PageHeader } from "@/components/explain/PageHeader";
import { CallReviewPanel } from "./CallReviewPanel";

const PAGE = 200;
const CITIES = [
  { value: "", label: "Both cities" },
  { value: "Ghaziabad", label: "Ghaziabad" },
  { value: "Hubli-Dharwad", label: "Hubli-Dharwad" },
];

/**
 * Pilot Call Checker: the next call nobody has reviewed, one at a time, read 200 rows at a time
 * from the newest end instead of the whole program.
 */
export function CallCheckerQueue() {
  const { programId } = useProgram();
  const { session } = useAuth();
  const voicera = session?.role === "voicera";
  const dataset = voicera ? "kkb" : programId;
  const readOnly = session?.role === "jfc_readonly" || voicera;
  const email = (session?.email || "").toLowerCase();
  const [city, setCity] = useState(voicera ? "Hubli-Dharwad" : "");
  const [cursor, setCursor] = useState(0);
  // Calls submitted or skipped in this visit, so they leave the queue before the review map refreshes.
  const [passed, setPassed] = useState<Set<string>>(() => new Set());
  const [done, setDone] = useState(0);

  const listFn = useServerFn(fetchReviewCalls);
  const scope = { dataset, cityCampaign: city || undefined, dateFrom: voicera ? "2026-12-02" : undefined };
  // shortcut: pages are worked out from the row count at first load; rows synced later wait for the next visit.
  const total = useQuery({
    queryKey: ["review-queue-total", scope],
    queryFn: () => listFn({ data: { ...scope, offset: 0, limit: 1 } }),
    staleTime: 10 * 60_000,
  });
  const pages = useMemo(() => queuePages(total.data?.total ?? 0, PAGE), [total.data]);
  const window_ = pages[cursor];
  const page = useQuery({
    queryKey: ["review-queue-page", scope, window_?.offset, window_?.limit],
    queryFn: () => listFn({ data: { ...scope, offset: window_!.offset, limit: window_!.limit } }),
    enabled: !!window_,
    staleTime: 10 * 60_000,
  });
  const map = useReviewMap();
  const reviewed = useMemo(() => {
    const out = new Set<string>();
    if (map.data) buildStatusMap(map.data, email).forEach((s, k) => { if (s.is_reviewed) out.add(k); });
    return out;
  }, [map.data, email]);

  const next = page.data && map.data ? pickNext(page.data.rows, reviewed, passed) : undefined;
  const pageSpent = !!page.data && !!map.data && !next;
  const moreToRead = cursor < pages.length - 1;

  // A page with nothing left to review moves the queue to the next older page.
  useEffect(() => {
    if (pageSpent && moreToRead) setCursor((c) => c + 1);
  }, [pageSpent, moreToRead]);
  useEffect(() => { setCursor(0); }, [city, dataset]);

  const pass = () => { if (next) setPassed((s) => new Set(s).add(getReviewKey(next))); };
  const loading = total.isLoading || page.isLoading || map.isLoading || (pageSpent && moreToRead);
  const error = total.error ?? page.error ?? map.error;
  const read = window_ ? (total.data?.total ?? 0) - window_.offset : 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Call Checker"
        purpose="Listen to the next call nobody has reviewed yet and log its quality from the keyboard."
        sources={["snapshot", "app"]}
        asOf={`${dataset.toUpperCase()} program sheet snapshot · reviews saved to this dashboard and the Feedback Responses sheet`}
        toolbar={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            {!voicera && (
              <label className="flex items-center gap-2">
                City
                <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-sm text-foreground">
                  {CITIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </label>
            )}
            <span>Reviewing as <span className="font-medium text-foreground">{email || "unknown"}</span></span>
            {done > 0 && <span>{done.toLocaleString("en-IN")} reviewed this visit</span>}
            {total.data && <span>Searched the newest {Math.min(read, total.data.total).toLocaleString("en-IN")} of {total.data.total.toLocaleString("en-IN")} calls</span>}
          </div>
        }
      />

      {error ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">The queue could not load: {error.message}</p>
      ) : loading ? (
        <p className="flex items-center gap-2 py-16 text-sm text-muted-foreground justify-center"><Loader2 className="h-4 w-4 animate-spin" /> Finding the next call to review</p>
      ) : total.data?.total === 0 ? (
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">The program sheet has no calls for this city yet.</p>
      ) : !next ? (
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          Every call that was picked up has a review{passed.size > 0 ? ", apart from the ones you skipped" : ""}. Nothing is waiting.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-base font-semibold">{next.call_id || next.job_id}</h2>
            <p className="text-xs text-muted-foreground">
              {[next.city_campaign, next.language, next.campaign_type, next.campaign_day, next.call_outcome, next.call_duration_seconds && `${next.call_duration_seconds} s`].filter(Boolean).join(" · ")}
            </p>
          </div>
          <CallReviewPanel
            call={next}
            dataset={dataset}
            reviewerEmail={email}
            readOnly={readOnly}
            onDone={() => { setDone((n) => n + 1); pass(); }}
            onSkip={pass}
          />
        </>
      )}
    </div>
  );
}
