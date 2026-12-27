// Pure merge of two program aggregate payloads that cover different rows (e.g. the
// Ghaziabad project and the Karnataka/Hubli project). Counts add up; the one average
// (avgDuration, over answered calls) is weighted by answered calls.
import type { AggregatePayload, CampaignDropCausesPayload, KkbDropAnalysisPayload, ProgramAggregates, ProgramMetricsRaw } from "./snapshot.functions";

type Counted = { count: number };

function sumBy<T extends Record<string, unknown>>(a: T[], b: T[], key: (r: T) => string, nums: Array<keyof T>): T[] {
  const out = new Map<string, T>();
  for (const r of [...a, ...b]) {
    const k = key(r);
    const prev = out.get(k);
    if (!prev) { out.set(k, { ...r }); continue; }
    const next = { ...prev };
    for (const n of nums) (next as Record<string, unknown>)[n as string] = (Number(prev[n]) || 0) + (Number(r[n]) || 0);
    out.set(k, next);
  }
  return [...out.values()];
}

const byCount = <T extends Counted>(field: keyof T) => (a: T[], b: T[]) =>
  sumBy(a as unknown as Array<T & Record<string, unknown>>, b as unknown as Array<T & Record<string, unknown>>, (r) => String(r[field]), ["count"]) as T[];

function sumNumbers(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { ...a };
  for (const [k, v] of Object.entries(b)) if (typeof v === "number") out[k] = (Number(out[k]) || 0) + v;
  return out;
}

export function mergeMetrics(a: ProgramMetricsRaw, b: ProgramMetricsRaw): ProgramMetricsRaw {
  const out: ProgramMetricsRaw = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === "number" && k !== "avgDuration") out[k] = (Number(out[k]) || 0) + v;
    else if (!(k in out)) out[k] = v;
  }
  const wa = Number(a.answeredCalls) || 0, wb = Number(b.answeredCalls) || 0;
  if (a.avgDuration != null || b.avgDuration != null) {
    out.avgDuration = wa + wb > 0
      ? Math.round(((Number(a.avgDuration) || 0) * wa + (Number(b.avgDuration) || 0) * wb) / (wa + wb) * 10) / 10
      : 0;
  }
  return out;
}

export function mergeAggregates(a: ProgramAggregates, b: ProgramAggregates): ProgramAggregates {
  const perDay = sumBy(
    a.perDay as unknown as Array<Record<string, unknown>>, b.perDay as unknown as Array<Record<string, unknown>>,
    // The RPC emits one row per date (day/type/language are MIN() per project), so date is the key.
    (r) => String(r.date),
    ["rows", "answered", "engaged", "converted", "new_jobs", "high_intent"],
  ).map((r) => ({ ...r, answered_pct: Number(r.rows) > 0 ? Math.round((100 * Number(r.answered)) / Number(r.rows)) : 0 })) as unknown as ProgramAggregates["perDay"];
  const kpis = sumNumbers(a.kpis, b.kpis);
  // Percentages do not add up: recompute them from the merged counts.
  const total = Number(kpis.total_calls ?? kpis.total_rows) || 0;
  for (const [pctKey, countKey] of [["answered_pct", "answered"], ["engaged_pct", "engaged"]] as const) {
    if (pctKey in kpis && countKey in kpis) kpis[pctKey] = total > 0 ? Math.round((100 * Number(kpis[countKey])) / total) : 0;
  }
  return {
    kpis,
    perDay,
    drops: byCount<ProgramAggregates["drops"][number]>("reason")(a.drops, b.drops),
    intents: byCount<ProgramAggregates["intents"][number]>("score")(a.intents, b.intents),
    regions: byCount<ProgramAggregates["regions"][number]>("region")(a.regions, b.regions),
    phases: byCount<ProgramAggregates["phases"][number]>("phase")(a.phases, b.phases),
    jobStatus: byCount<ProgramAggregates["jobStatus"][number]>("status")(a.jobStatus, b.jobStatus),
    outcomes: byCount<ProgramAggregates["outcomes"][number]>("outcome")(a.outcomes, b.outcomes),
    dkbIntents: byCount<ProgramAggregates["dkbIntents"][number]>("score")(a.dkbIntents, b.dkbIntents),
    dropAnalysis: sumBy(
      a.dropAnalysis as unknown as Array<Record<string, unknown>>, b.dropAnalysis as unknown as Array<Record<string, unknown>>,
      (r) => `${r.stage}|${r.reason}`, ["gzb", "ka", "total"],
    ) as unknown as ProgramAggregates["dropAnalysis"],
  };
}

/** Merge a second project's payload into the main one. An empty or failed extra payload leaves main unchanged. */
const STATUS_RANK: Record<string, number> = { error: 3, partial: 2, syncing: 1 };
const worse = (a: string, b: string) => ((STATUS_RANK[b] ?? 0) > (STATUS_RANK[a] ?? 0) ? b : a);
// A project with no sync row has no time to compare; the other project's time stands (null made the top bar say "never" and re-sync on every visit).
const older = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);

export function mergePayloads(main: AggregatePayload, extra: AggregatePayload): AggregatePayload {
  // Never show Hubli alone as if it were everything: a failed main read stays a failed read.
  if (main.error) return main;
  // A failed Hubli read keeps the main numbers and marks the sync partial, so the page says data is incomplete.
  if (extra.error) return { ...main, syncStatus: worse(main.syncStatus, "partial"), missingSource: "Hubli-Dharwad" };
  // Hubli answered with no rows for these filters: nothing failed, so keep main as is (no "could not be loaded" banner).
  if (extra.source !== "snapshot") return main;
  if (main.source !== "snapshot") return extra;
  const aggregates = mergeAggregates(main.aggregates, extra.aggregates);
  const totalRows = Number(aggregates.kpis.total_calls ?? 0);
  return {
    ...main,
    totalRows,
    snapshotRowCount: main.snapshotRowCount + extra.snapshotRowCount,
    connectionCount: main.connectionCount + extra.connectionCount,
    lastSyncedAt: older(main.lastSyncedAt, extra.lastSyncedAt),
    syncStatus: worse(main.syncStatus, extra.syncStatus),
    aggregates,
    // metric groups are pre-formatted text cards and cannot be added up; keep the main project's.
    metricGroups: main.metricGroups,
    metrics: mergeMetrics(main.metrics, extra.metrics),
    campaigns: aggregates.perDay,
    emptyReason: totalRows === 0 ? "no_results" : undefined,
  };
}

/** Drop heatmap: add matching buckets and stages, then recompute the max cell and grand total. */
export function mergeDropAnalysis(a: KkbDropAnalysisPayload, b: KkbDropAnalysisPayload): KkbDropAnalysisPayload {
  const stages = [...a.stages];
  for (const st of b.stages) if (!stages.some((x) => x.key === st.key)) stages.push(st);
  const buckets = new Map<string, KkbDropAnalysisPayload["buckets"][number]>();
  for (const bk of [...a.buckets, ...b.buckets]) {
    const prev = buckets.get(bk.bucket);
    if (!prev) { buckets.set(bk.bucket, { ...bk, byStage: { ...bk.byStage }, raw: [...bk.raw] }); continue; }
    for (const [k, v] of Object.entries(bk.byStage)) prev.byStage[k] = (prev.byStage[k] ?? 0) + (Number(v) || 0);
    prev.total += Number(bk.total) || 0;
    for (const r of bk.raw) {
      const hit = prev.raw.find((x) => x.reason === r.reason);
      if (hit) hit.count += r.count; else prev.raw.push({ ...r });
    }
  }
  const list = [...buckets.values()];
  const maxCell = Math.max(0, ...list.flatMap((bk) => Object.values(bk.byStage).map(Number)));
  return { stages, buckets: list, maxCell, grandTotal: (a.grandTotal || 0) + (b.grandTotal || 0) };
}

/** Funnel stage click: both projects' call ids, counts added. */
export function mergeCallIds(a: { count: number; ids: string[] }, b: { count: number; ids: string[] }) {
  return { count: a.count + b.count, ids: [...a.ids, ...b.ids] };
}

// Which call count each KKB stage's average duration is taken over (get_funnel_durations).
const DURATION_WEIGHT: Record<string, string> = {
  calls: "answeredCalls", picked: "answeredCalls", engaged: "engagedCalls",
  jobs: "jobsShownCalls", intent: "highIntentCalls", apps: "applicationsTotal",
};

/** Average durations per stage, weighted by each project's calls at that stage. A side with no
 *  calls at a stage (0) does not pull the average down; without weights both sides count equally. */
export function mergeDurations(a: Record<string, number>, b: Record<string, number>, wa: ProgramMetricsRaw, wb: ProgramMetricsRaw): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const va = a[k] ?? 0, vb = b[k] ?? 0;
    if (!va || !vb) { out[k] = va || vb; continue; }
    const key = DURATION_WEIGHT[k];
    const xa = key ? Number(wa[key]) || 0 : 0, xb = key ? Number(wb[key]) || 0 : 0;
    out[k] = Math.round(xa + xb > 0 ? (va * xa + vb * xb) / (xa + xb) : (va + vb) / 2);
  }
  return out;
}

/** Campaign drop causes hold percentages, so they cannot be added: use the project with more of the campaign's calls. */
export function pickDropCauses(a: CampaignDropCausesPayload, b: CampaignDropCausesPayload): CampaignDropCausesPayload {
  return b.sampleCalls > a.sampleCalls ? b : a;
}

/** Adds the optional Hubli (KA) leg. A failed leg (null) keeps the main data and sets kaUnavailable,
 *  so the page can say Hubli is missing instead of showing UP-only numbers as complete. */
export function withKa<T extends object>(main: T, ka: T | null, merge: (a: T, b: T) => T): T & { kaUnavailable?: boolean } {
  return ka ? merge(main, ka) : { ...main, kaUnavailable: true };
}
