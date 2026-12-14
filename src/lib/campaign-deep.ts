export interface CampaignBatchStat {
  batch_id: string;
  calls: number;
  connected: number;
  out_calls: number;
  out_connected: number;
  people: number;
  reached: number;
  first_day: string | null;
  last_day: string | null;
  last_call: string | null;
}

export interface BatchPeopleRow {
  reached: boolean;
  k: number;
  people: number;
  engaged_reported: number;
  engaged: number;
  applied_reported: number;
  applied: number;
}
export interface BatchHour { hour: number; calls: number; connected: number; avg_talk_s: number | null }
export interface BatchDay { day: string; calls: number; connected: number }
export interface BatchDrop { label: string; calls: number; avg_talk_s: number | null; engaged: number }
export interface BatchStage { stage: string; calls: number }
export interface BatchTalk { b: number; calls: number }
export interface CampaignBatchKpis {
  calls: number;
  connected: number;
  outCalls: number;
  outConnected: number;
  engagedReported: number;
  engaged: number;
  appliedReported: number;
  applied: number;
  avgTalkS: number | null;
}
export interface CampaignDeepData {
  contacts: number | null;
  kpis: CampaignBatchKpis;
  people: BatchPeopleRow[];
  hours: BatchHour[];
  daily: BatchDay[];
  drops: BatchDrop[];
  stages: BatchStage[];
  talk: BatchTalk[];
}
export interface CampaignBatchHeader {
  batch_id: string;
  name: string | null;
  agent_id: string;
  agent_name: string;
  status: string | null;
  total_contacts: number | null;
  created_at: string | null;
  synced_at: string;
  schedule: { days?: number[]; start_time?: string; end_time?: string; timezone?: string } | null;
}
export interface CampaignBatchPeer {
  batch_id: string;
  name: string | null;
  first_day: string | null;
  people: number;
  reached: number;
  answered: number;
  voicemail: number;
  no_words: number;
  opening: number;
  talk: number;
  staged: number;
}

export interface FunnelStep {
  id: "list" | "dialled" | "reached" | "engaged" | "applied";
  label: string;
  value: number | null;
  reported: number | null;
  before: number | null;
  lost: number | null;
  lostShare: number | null;
  biggestLoss: boolean;
}

export function peopleFunnel(deep: Pick<CampaignDeepData, "contacts" | "people">): FunnelStep[] {
  const dialled = deep.people.reduce((sum, row) => sum + row.people, 0);
  const reachedRows = deep.people.filter((row) => row.reached);
  const reached = reachedRows.reduce((sum, row) => sum + row.people, 0);
  const engagedReported = reachedRows.reduce((sum, row) => sum + row.engaged_reported, 0);
  const appliedReported = reachedRows.reduce((sum, row) => sum + row.applied_reported, 0);
  const engaged = engagedReported ? reachedRows.reduce((sum, row) => sum + row.engaged, 0) : null;
  const applied = appliedReported ? reachedRows.reduce((sum, row) => sum + row.applied, 0) : null;
  const contacts = Math.max(deep.contacts ?? 0, dialled);
  const definitions: Array<Pick<FunnelStep, "id" | "label" | "value" | "reported" | "before">> = [
    { id: "list", label: "In the list", value: contacts, reported: contacts, before: null },
    { id: "dialled", label: "Dialled", value: dialled, reported: dialled, before: contacts },
    { id: "reached", label: "Reached", value: reached, reported: reached, before: dialled },
    { id: "engaged", label: "Engaged", value: engaged, reported: engagedReported, before: engagedReported },
    { id: "applied", label: "Applied", value: applied, reported: appliedReported, before: appliedReported },
  ];
  const largestLoss = Math.max(0, ...definitions.map((step) => step.before === null || step.value === null ? 0 : Math.max(0, step.before - step.value)));
  return definitions.map((step) => {
    const lost = step.before === null || step.value === null ? null : Math.max(0, step.before - step.value);
    return {
      ...step,
      lost,
      lostShare: lost === null || !step.before ? null : lost / step.before,
      biggestLoss: lost !== null && lost > 0 && lost === largestLoss,
    };
  });
}

export function byAttempt(rows: BatchPeopleRow[]) {
  const buckets = [1, 2, 3, 4].map((attempt) => ({ attempt, label: attempt === 4 ? "4+" : String(attempt), reached: 0, neverReached: 0 }));
  for (const row of rows) {
    const bucket = buckets[Math.min(4, Math.max(1, row.k)) - 1]!;
    if (row.reached) bucket.reached += row.people;
    else bucket.neverReached += row.people;
  }
  return buckets;
}

type VolumeRow = { calls: number; connected: number };
type Rated<T extends VolumeRow> = T & { rate: number };
function bestWorst<T extends VolumeRow>(rows: T[], minimum: number): { best: Rated<T>; worst: Rated<T> } | null {
  const qualifying = rows.filter((row) => row.calls >= minimum).map((row) => ({ ...row, rate: row.connected / row.calls }));
  if (qualifying.length < 2) return null;
  const sorted = [...qualifying].sort((a, b) => b.rate - a.rate);
  return { best: sorted[0]!, worst: sorted[sorted.length - 1]! };
}
export function bestWorstHour(rows: BatchHour[], minimum = 30) { return bestWorst(rows, minimum); }
export function bestWorstDays(rows: BatchDay[], minimum = 50) { return bestWorst(rows, minimum); }

export const END_STAGE_LABELS = {
  voicemail: "Voicemail or carrier message",
  no_words: "Said nothing after hello",
  opening: "Left during the bot's opening",
  short_talk: "Talked under a minute",
  talk: "Talked a minute or more",
} as const;
export type EndStageKey = keyof typeof END_STAGE_LABELS;
export function endStages(rows: BatchStage[]) {
  const total = rows.reduce((sum, row) => sum + row.calls, 0);
  const missing = rows.filter((row) => !row.stage || row.stage === "unknown").reduce((sum, row) => sum + row.calls, 0);
  const staged = total - missing;
  return {
    total,
    staged,
    missing,
    rows: (Object.keys(END_STAGE_LABELS) as EndStageKey[]).map((stage) => {
      const calls = rows.filter((row) => row.stage === stage).reduce((sum, row) => sum + row.calls, 0);
      return { stage, label: END_STAGE_LABELS[stage], calls, share: staged ? calls / staged : null };
    }),
  };
}

export type RayaStage = "failed" | "stopped" | "created" | "finished" | "running" | "unknown";
export function stageOfRaya(status: string | null | undefined): RayaStage {
  const value = status?.trim() ?? "";
  if (/\b(fail|error)/i.test(value)) return "failed";
  if (/\b(stopped|paused)\b/i.test(value)) return "stopped";
  if (/^not[ _]started$/i.test(value)) return "created";
  if (/\b(inactive|completed?|done|finished)\b/i.test(value)) return "finished";
  if (value) return "running";
  return "unknown";
}

export function needsAttention(
  batch: { status: string | null; last_call?: string | null; created_at?: string | null; createdAt?: string | null },
  now: number | Date,
): boolean {
  const stage = stageOfRaya(batch.status);
  if (stage === "failed") return true;
  if (stage !== "created" && stage !== "stopped") return false;
  const activity = Math.max(0, ...[batch.last_call, batch.created_at, batch.createdAt]
    .map((value) => value ? Date.parse(value) : Number.NaN).filter(Number.isFinite));
  if (!activity) return false;
  const nowMs = typeof now === "number" ? now : now.getTime();
  return nowMs - activity < 7 * 24 * 60 * 60_000;
}
