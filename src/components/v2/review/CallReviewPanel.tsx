import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Flag, Loader2, MicOff, Star, X } from "lucide-react";
import { fetchCallDetail, submitReview, type ReviewDataset } from "@/lib/review.functions";
import { useExistingReviews } from "@/programs/useProgramAggregates";
import { keyAction } from "@/lib/v2/review-keys";
import { activeTurn, parseTurns } from "@/lib/v2/review-transcript";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { ReviewCall } from "@/lib/review-ui";

// Same names and order as ISSUE_OPTIONS in routes/review_.$callId.tsx and the server whitelist in review-fields.ts.
const ISSUES: Array<{ id: string; desc: string; kkbOnly?: boolean }> = [
  { id: "Latency Issue", desc: "Bot paused too long before answering" },
  { id: "Flow Broken", desc: "Conversation jumped or skipped steps" },
  { id: "Data Not Capturing", desc: "Bot did not record what the person said" },
  { id: "Transcript Issue", desc: "Speech-to-text errors or garbled text" },
  { id: "Hallucinating", desc: "Bot made up something nobody said" },
  { id: "Wrong Language", desc: "Bot spoke the wrong language" },
  { id: "API Failing", desc: "Errors or failures during the call" },
  { id: "Irrelevant Job Shared", desc: "Job did not match the person", kkbOnly: true },
  { id: "Weak Introduction", desc: "Introduction needs to be better" },
  { id: "No Issues", desc: "Everything looked right" },
];
const RATING_WORD = ["Not rated", "Very poor", "Poor", "Okay", "Good", "Excellent"];
const RAYA_AUDIO = "https://api.getraya.app/call_recording/";

type TurnFlag = { turn: number; note: string };

/**
 * One call, reviewed from the keyboard. Used by the pilot queue (/review) and the pilot call page.
 * The phone number never reaches this screen: list rows carry none and transcripts are masked on the server.
 */
export function CallReviewPanel({
  call,
  dataset,
  reviewerEmail,
  readOnly,
  onDone,
  onSkip,
}: {
  call: ReviewCall;
  dataset: ReviewDataset;
  reviewerEmail: string;
  readOnly: boolean;
  onDone: () => void;
  onSkip?: () => void;
}) {
  const callId = call.call_id || call.job_id;
  const qc = useQueryClient();
  const detailFn = useServerFn(fetchCallDetail);
  const submitFn = useServerFn(submitReview);
  const detail = useQuery({
    queryKey: ["call-detail", dataset, callId],
    queryFn: () => detailFn({ data: { dataset, callId } }),
    staleTime: 5 * 60_000,
  });
  const turns = useMemo(() => parseTurns(detail.data?.call_transcript), [detail.data]);
  const timed = turns.some((t) => t.start !== undefined);
  const recording = detail.data?.call_recording_url;
  const src = typeof recording === "string" && recording.startsWith(RAYA_AUDIO) ? recording : undefined;
  const issues = useMemo(() => ISSUES.filter((o) => !o.kkbOnly || dataset === "kkb"), [dataset]);
  const isSharedAdmin = reviewerEmail === "admin@bluedots.com";

  const [picked, setPicked] = useState<string[]>([]);
  const [rating, setRating] = useState(0);
  const [notes, setNotes] = useState("");
  const [flags, setFlags] = useState<TurnFlag[]>([]);
  const [flagTurn, setFlagTurn] = useState<number | null>(null);
  const [flagNote, setFlagNote] = useState("");
  const [ratingMode, setRatingMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [time, setTime] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const flagInput = useRef<HTMLInputElement | null>(null);

  // A previous review of mine is loaded so resubmitting never blanks it.
  const existing = useExistingReviews(call.call_id || null, call.job_id || null);
  useEffect(() => {
    setPicked([]); setRating(0); setNotes(""); setFlags([]); setFlagTurn(null); setFlagNote(""); setRatingMode(false); setTime(0);
  }, [callId]);
  useEffect(() => {
    const mine = existing.data?.find((r) => (r.reviewer_email || "").toLowerCase() === reviewerEmail);
    if (!mine) return;
    setPicked((mine.quantitative_issues || "").split(",").map((s) => s.trim()).filter(Boolean));
    setRating(mine.overall_rating ?? 0);
    setNotes(mine.reviewer_notes || "");
    try { const p = JSON.parse(mine.turn_flags || "[]"); if (Array.isArray(p)) setFlags(p); } catch { /* ignore */ }
  }, [existing.data, reviewerEmail]);

  function toggle(id: string) {
    setPicked((prev) => {
      if (id === "No Issues") return prev.includes(id) ? [] : [id];
      const rest = prev.filter((x) => x !== "No Issues");
      return rest.includes(id) ? rest.filter((x) => x !== id) : [...rest, id];
    });
  }

  const missing = isSharedAdmin
    ? "The shared admin account cannot submit reviews. Sign in with your own email."
    : picked.length === 0 ? "Pick at least one issue, or No Issues." : rating === 0 ? "Give a rating from 1 to 5." : "";

  async function submit() {
    if (readOnly || submitting) return;
    if (missing) { toast.error(missing); return; }
    setSubmitting(true);
    const cid = call.call_id?.trim() || null;
    const jid = call.job_id?.trim() || null;
    const review = {
      job_id: jid ?? cid ?? "unknown",
      call_id: cid ?? jid ?? "unknown",
      reviewer_email: reviewerEmail,
      reviewer_name: reviewerEmail,
      campaign_day: call.campaign_day, campaign_type: call.campaign_type, language: call.language,
      city_campaign: call.city_campaign, company_name: call.company_name,
      call_outcome: call.call_outcome, job_status_in_master: call.job_status,
      reviewer_notes: notes, quantitative_issues: picked.join(", "),
      turn_flags: JSON.stringify(flags), overall_rating: rating,
      review_type: "transcript", dataset,
    };
    try {
      await submitFn({ data: { review } });
      qc.invalidateQueries({ queryKey: ["review-map"] });
      qc.invalidateQueries({ queryKey: ["existing-reviews", cid, jid] });
      toast.success("Review saved");
      onDone();
    } catch (e) {
      toast.error(`Could not save: ${e instanceof Error ? e.message : "try again"}`);
    } finally {
      setSubmitting(false);
    }
  }

  function addFlag() {
    if (!flagTurn || !flagNote.trim()) return;
    setFlags((p) => [...p, { turn: flagTurn, note: flagNote.trim() }]);
    setFlagTurn(null); setFlagNote("");
  }

  function playPause() {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play(); else a.pause();
  }

  // The latest handlers, read by one window listener.
  const handler = useRef<(e: KeyboardEvent) => void>(() => {});
  handler.current = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const el = e.target as HTMLElement | null;
    if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
    // Space and Enter keep their usual job on links and buttons, except the issue, rating and transcript buttons.
    if ((e.key === " " || e.key === "Enter") && el && ["BUTTON", "A", "AUDIO"].includes(el.tagName) && !el.closest("[data-review-keys]")) return;
    const act = keyAction(e.key, ratingMode, readOnly ? 0 : issues.length);
    if (!act) return;
    if (readOnly && act.type !== "play" && act.type !== "skip") return;
    e.preventDefault();
    if (act.type === "play") playPause();
    else if (act.type === "issue") toggle(issues[act.index].id);
    else if (act.type === "rate-mode") setRatingMode(true);
    else if (act.type === "rate") { setRating(act.value); setRatingMode(false); }
    else if (act.type === "cancel") setRatingMode(false);
    else if (act.type === "submit") void submit();
    else if (act.type === "skip") onSkip?.();
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => handler.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const playing = activeTurn(turns, time);
  const flagged = new Set(flags.map((f) => f.turn));

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <section className="space-y-3 lg:col-span-3" aria-label="Recording and transcript">
        <div className="rounded-lg border bg-card p-3">
          {detail.isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading recording</p>
          ) : src ? (
            <audio ref={audio} src={src} controls preload="metadata" className="w-full" aria-label="Call recording" onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} />
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><MicOff className="h-4 w-4" /> No recording for this call. Read the transcript, or skip it.</p>
          )}
        </div>
        <div className="rounded-lg border bg-card">
          <div className="flex items-baseline justify-between gap-2 border-b px-4 py-2.5">
            <h2 className="text-sm font-semibold">Transcript</h2>
            <p className="text-xs text-muted-foreground">
              {detail.isLoading ? "Loading" : `${turns.length} turns`}{src && timed ? ", click a turn to play from there" : ""}
            </p>
          </div>
          <ol data-review-keys className="max-h-[60vh] space-y-1.5 overflow-y-auto p-3">
            {detail.isError ? (
              <li className="py-8 text-center text-sm text-destructive">Transcript could not load: {detail.error.message}</li>
            ) : !detail.isLoading && turns.length === 0 ? (
              <li className="py-8 text-center text-sm text-muted-foreground">This call has no transcript.</li>
            ) : turns.map((t, i) => {
              const n = i + 1;
              const seekable = src && t.start !== undefined;
              return (
                <li key={n} className={cn("group flex gap-2 rounded-md border p-2.5 text-sm", playing === i ? "border-primary bg-primary/5" : "border-transparent", flagged.has(n) && "border-l-4 border-l-destructive")}>
                  <span className="w-14 shrink-0 text-xs text-muted-foreground">
                    <span className={cn("font-medium", t.speaker === "Bot" ? "text-primary" : "text-foreground")}>{t.speaker}</span>
                    <span className="block">#{n}</span>
                  </span>
                  {seekable ? (
                    <button type="button" className="min-w-0 flex-1 text-left leading-relaxed hover:underline" onClick={() => { if (audio.current) { audio.current.currentTime = t.start!; void audio.current.play(); } }}>
                      {t.text}
                    </button>
                  ) : (
                    <p className="min-w-0 flex-1 whitespace-pre-wrap leading-relaxed">{t.text}</p>
                  )}
                  {!readOnly && (
                    <button type="button" aria-label={`Flag turn ${n}`} onClick={() => { setFlagTurn(n); setTimeout(() => flagInput.current?.focus(), 0); }} className="h-7 w-7 shrink-0 rounded text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100">
                      <Flag className="mx-auto h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        {detail.data?.final_summary && (
          <div className="rounded-lg border bg-card p-3 text-sm">
            <h2 className="text-xs font-medium text-muted-foreground">Bot summary</h2>
            <p className="mt-1">{detail.data.final_summary}</p>
          </div>
        )}
      </section>

      <aside className="space-y-3 lg:col-span-2" aria-label="Your review">
        <KeyLegend ratingMode={ratingMode} readOnly={readOnly} tenth={issues.length === 10} />
        {readOnly ? (
          <p className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">Your role can listen but not submit reviews.</p>
        ) : (
          <>
            <fieldset data-review-keys className="rounded-lg border bg-card p-3">
              <legend className="px-1 text-sm font-semibold">Issues</legend>
              <div className="grid gap-1">
                {issues.map((o, i) => {
                  const on = picked.includes(o.id);
                  return (
                    <button key={o.id} type="button" aria-pressed={on} onClick={() => toggle(o.id)} className={cn("flex items-start gap-2 rounded-md border px-2.5 py-2 text-left text-sm", on ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted")}>
                      <kbd className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border bg-muted text-[11px] font-medium">{i === 9 ? 0 : i + 1}</kbd>
                      <span className="min-w-0"><span className="block font-medium">{o.id}</span><span className="block text-xs text-muted-foreground">{o.desc}</span></span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset data-review-keys className="rounded-lg border bg-card p-3">
              <legend className="px-1 text-sm font-semibold">Rating</legend>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" onClick={() => setRating(n)} aria-label={`Rate ${n}: ${RATING_WORD[n]}`} aria-pressed={rating === n} className="rounded p-1 hover:bg-muted">
                    <Star className={cn("h-6 w-6", n <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground")} />
                  </button>
                ))}
                <span className={cn("ml-2 text-xs", ratingMode ? "font-medium text-primary" : "text-muted-foreground")}>
                  {ratingMode ? "Press 1 to 5" : RATING_WORD[rating]}
                </span>
              </div>
            </fieldset>

            <div className="rounded-lg border bg-card p-3 space-y-2">
              <label htmlFor="flag-note" className="block text-sm font-semibold">Flag a turn</label>
              <div className="flex gap-2">
                <Input aria-label="Turn number" type="number" min={1} max={turns.length || undefined} value={flagTurn ?? ""} onChange={(e) => setFlagTurn(Number(e.target.value) || null)} placeholder="Turn" className="w-20" />
                <Input id="flag-note" ref={flagInput} value={flagNote} onChange={(e) => setFlagNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addFlag(); } }} placeholder="What went wrong in this turn" />
                <Button type="button" variant="outline" onClick={addFlag} disabled={!flagTurn || !flagNote.trim()}>Add</Button>
              </div>
              {flags.length > 0 && (
                <ul className="space-y-1">
                  {flags.map((f, i) => (
                    <li key={i} className="flex items-start gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-xs">
                      <span className="font-semibold text-destructive">Turn {f.turn}</span>
                      <span className="flex-1">{f.note}</span>
                      <button type="button" aria-label={`Remove flag on turn ${f.turn}`} onClick={() => setFlags((p) => p.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border bg-card p-3">
              <label htmlFor="review-notes" className="text-sm font-semibold">Notes</label>
              <Textarea id="review-notes" value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 500))} onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.blur(); }} rows={2} className="mt-2" placeholder="Anything else (optional)" />
              <p className="mt-1 text-right text-xs text-muted-foreground">{notes.length}/500</p>
            </div>

            <div className="sticky bottom-0 space-y-1.5 rounded-lg border bg-card/95 p-3 backdrop-blur">
              {missing && <p className="text-center text-xs text-muted-foreground">{missing}</p>}
              <div className="flex gap-2">
                {onSkip && <Button type="button" variant="outline" onClick={onSkip}>Skip</Button>}
                <Button type="button" className="flex-1" onClick={() => void submit()} disabled={submitting || isSharedAdmin}>
                  {submitting ? "Saving" : onSkip ? "Submit and next" : "Submit"}
                </Button>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

function KeyLegend({ ratingMode, readOnly, tenth }: { ratingMode: boolean; readOnly: boolean; tenth: boolean }) {
  const keys: Array<[string, string]> = readOnly
    ? [["Space", "play or pause"], ["S", "skip"]]
    : [["Space", "play or pause"], [tenth ? "1-9, 0" : "1-9", "toggle an issue"], ["R then 1-5", "rating"], ["Enter", "submit and next"], ["S", "skip"], ["Esc", "cancel rating"]];
  return (
    <div className="rounded-lg border bg-muted/30 p-3 text-xs" aria-live="polite">
      <p className="mb-1.5 font-medium text-foreground">{ratingMode ? "Rating: press 1 to 5, Esc to cancel" : "Keys (not while typing in a box)"}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {keys.map(([k, v]) => (
          <div key={k} className="contents">
            <dt><kbd className="rounded border bg-background px-1.5 py-0.5 font-mono text-[11px]">{k}</kbd></dt>
            <dd className="text-muted-foreground">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
