import type { SupabaseClient } from "@supabase/supabase-js";
import { parseTranscript, sentenceFor } from "./detect";
import {
  CATEGORY, MIN_CALLS, campaignHistory, describe, familyOf, issueId, kindOf, priorityOf,
  shiftDay, timeInCall, uniqueIds, verdictOf,
  type HistoryRow, type IssueFamily, type Kind, type Priority, type Verdict,
} from "./issues";
import { comparePatterns, type PatternHit, type Rates, type StepRow } from "./patterns";
import { WATCHED } from "./outcome";
import {
  afterFix, changeOf, lifecycle, sequenceOutcomes, shiftOf, whereTheyLeave,
  type AfterFix, type Change, type DayCount, type IssueStatus, type LeaveStats,
  type SequenceStat, type SetStatus, type Shift,
} from "./trends";
import { isRetiredAgent } from "./bots";
import { outputsOf, transcriptOf } from "./scan.server";

export type Example = { callId: string; at: string };
export type Issue = {
  id: string; kind: Kind; signature: string; family: IssueFamily; agent: string;
  title: string; category: string; priority: Priority; what: string; why: string; fix: string;
  calls: number; of: number; rate: number; before: number | null;
  firstSeen: string | null; lastSeen: string | null; isNew: boolean; campaigns: string;
  history: HistoryRow[]; examples: Example[]; status: IssueStatus; fixedOn: string | null;
  ref: string | null; note: string | null; change: Change;
} & AfterFix;
export type CampaignIssue = Issue & { prevCalls: number; prevOf: number; verdict: Verdict };
export type Behaviour = { agent: string; leave: LeaveStats; sequences: SequenceStat[] };

type Scope = { from: string | null; to: string | null; batch: string | null };
const period = (from: string, to: string): Scope => ({ from, to, batch: null });
const batch = (id: string): Scope => ({ from: null, to: null, batch: id });
const args = (s: Scope) => ({ p_from: s.from, p_to: s.to, p_batch: s.batch });
const SEP = "|";
const NO_FIX: AfterFix & Pick<Issue, "status" | "fixedOn" | "ref" | "note" | "change" | "history"> = {
  open: "Open", fixStatus: "", afterFix: "", status: "New", fixedOn: null, ref: null,
  note: null, change: "Steady", history: [],
};

async function rpc<T>(client: SupabaseClient, name: string, params?: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(name, params);
  if (error) throw new Error(error.message);
  return data as T;
}

function base(signature: string, agent: string, snippet: string | null, calls: number, of: number,
  extra: { share?: number; before?: number | null } = {}) {
  const rate = of ? calls / of : 0;
  const before = extra.before ?? null;
  return {
    id: issueId(signature), kind: kindOf(signature), signature, family: familyOf(signature), agent,
    ...describe(signature, snippet, extra.share,
      kindOf(signature) === "Pattern" ? { now: rate, before } : undefined),
    category: CATEGORY[familyOf(signature)] ?? "Other",
    priority: priorityOf(signature, calls, of), calls, of, rate, before, ...NO_FIX,
  };
}

async function scanned(client: SupabaseClient, scope: Scope): Promise<Map<string, number>> {
  const rows = await rpc<{ agent: string; n: number }[]>(client, "bot_doctor_scanned", args(scope));
  return new Map(rows.map((r) => [r.agent, Number(r.n)]));
}

async function previousBatch(client: SupabaseClient, batchId: string): Promise<string | null> {
  return await rpc<string | null>(client, "bot_doctor_previous_batch", { p_batch: batchId });
}

async function rules(client: SupabaseClient, scope: Scope, from: string | null): Promise<Issue[]> {
  const [of, rows, perBatch, inScope] = await Promise.all([
    scanned(client, scope),
    rpc<any[]>(client, "bot_doctor_rule_groups", args(scope)),
    rpc<any[]>(client, "bot_doctor_rule_per_batch", args(scope)),
    rpc<any[]>(client, "bot_doctor_campaigns_in_scope", args(scope)),
  ]);
  const batchIds = [...new Set(perBatch.map((r) => String(r.batch_id)))];
  const infoRows = batchIds.length
    ? await rpc<any[]>(client, "bot_doctor_batch_info", { p_ids: batchIds }) : [];
  const batchInfo = new Map(infoRows.map((r) => [String(r.batch_id), { name: r.name ?? `#${r.batch_id}`, of: Number(r.of) }]));
  const byKey = new Map<string, any[]>();
  for (const row of perBatch) {
    const key = `${row.agent}${SEP}${row.signature}`;
    byKey.set(key, [...(byKey.get(key) ?? []), row]);
  }
  const where = (key: string) => (byKey.get(key) ?? [])
    .sort((a, b) => Number(b.n) - Number(a.n)).slice(0, 3).map((r) => {
      const b = batchInfo.get(r.batch_id);
      return `${b?.name ?? `#${r.batch_id}`}: ${r.n}/${b?.of ?? "?"}`;
    }).join("; ");

  const baseline = new Map<string, { batchId: string; day: string; of: number }>();
  for (const agent of new Set(inScope.map((r) => String(r.agent)))) {
    const first = inScope.filter((r) => r.agent === agent)
      .sort((a, b) => String(a.day).localeCompare(String(b.day)) || String(a.batch_id).localeCompare(String(b.batch_id)))[0];
    if (!first) continue;
    const prev = await previousBatch(client, String(first.batch_id));
    if (!prev || inScope.some((r) => r.batch_id === prev)) continue;
    const info = await rpc<any[]>(client, "bot_doctor_campaigns_in_scope", args(batch(prev)));
    const row = info[0];
    if (row) baseline.set(agent, { batchId: prev, day: String(row.day), of: Number(row.of) });
  }
  const baseCalls = new Map<string, number>();
  for (const b of baseline.values()) {
    const found = await rpc<any[]>(client, "bot_doctor_rule_per_batch", args(batch(b.batchId)));
    for (const r of found) baseCalls.set(`${r.agent}${SEP}${r.signature}${SEP}${r.batch_id}`, Number(r.n));
  }
  const history = (agent: string, key: string) => {
    const b = baseline.get(agent);
    const calls = new Map((byKey.get(key) ?? []).map((r) => [String(r.batch_id), Number(r.n)]));
    if (b) calls.set(b.batchId, baseCalls.get(`${key}${SEP}${b.batchId}`) ?? 0);
    const campaigns = inScope.filter((r) => r.agent === agent).map((r) => ({
      batchId: String(r.batch_id), name: r.name, day: String(r.day), of: Number(r.of),
    }));
    if (b) campaigns.push({ batchId: b.batchId, name: null, day: b.day, of: b.of });
    return campaignHistory(campaigns, calls).filter((h) => h.batchId !== b?.batchId);
  };
  const sigs = [...new Set(rows.map((r) => String(r.signature)))];
  const ever = sigs.length ? await rpc<any[]>(client, "bot_doctor_first_seen", { p_sigs: sigs }) : [];
  const first = new Map(ever.map((r) => [`${r.agent}${SEP}${r.signature}`, String(r.first_day)]));
  const issues: Issue[] = rows.map((r) => {
    const key = `${r.agent}${SEP}${r.signature}`;
    const firstSeen = first.get(key) ?? r.first_day;
    return {
      ...base(r.signature, r.agent, r.snippet, Number(r.n), of.get(r.agent) ?? 0),
      firstSeen, lastSeen: r.last_day, isNew: !!from && !!firstSeen && firstSeen >= from,
      campaigns: where(key), history: history(r.agent, key),
      examples: (r.examples ?? []).map((e: string) => {
        const [callId, turn, turns, duration] = e.split(SEP);
        return { callId, at: timeInCall(Number(turn), Number(turns), Number(duration)) };
      }),
    };
  });
  return [...issues, ...await constants(client, scope, of)];
}

async function constants(client: SupabaseClient, scope: Scope, of: Map<string, number>): Promise<Issue[]> {
  const rows = await rpc<any[]>(client, "bot_doctor_arg_values", args(scope));
  const groups = new Map<string, any[]>();
  for (const row of rows) {
    const key = `${row.agent}${SEP}${row.signature}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const out: Issue[] = [];
  for (const list of groups.values()) {
    const total = list.reduce((sum, r) => sum + Number(r.n), 0);
    const top = list.reduce((a, b) => Number(b.n) > Number(a.n) ? b : a);
    const share = Number(top.n) / total;
    if (total < 20 || share < 0.9) continue;
    const signature = String(top.signature).replace(/^arg_value:/, "arg_constant:");
    out.push({
      ...base(signature, top.agent, top.value, Number(top.n), of.get(top.agent) ?? 0, { share }),
      firstSeen: top.first_day, lastSeen: top.last_day, isNew: false, campaigns: "", examples: [],
    });
  }
  return out;
}

type FullStepRow = StepRow & {
  lastTurn: number; turns: number; botLines: number; durationS: number;
  applied: boolean | null; engaged: boolean | null; endStage: string | null;
};
async function stepRows(client: SupabaseClient, scope: Scope): Promise<FullStepRow[]> {
  const out: FullStepRow[] = [];
  for (let from = 0; ; from += 1000) {
    let query = client.rpc("bot_doctor_step_rows", args(scope)).range(from, from + 999);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows: any[] = data ?? [];
    out.push(...rows.map((r) => ({
      callId: String(r.call_id), agent: String(r.agent), lastBotHash: r.last_bot_hash,
      lastBotLine: r.last_bot_line, toolSeq: r.tool_seq, lineHashes: r.line_hashes,
      toolCount: Number(r.tool_count), maxToolRepeat: Number(r.max_tool_repeat),
      maxBotRun: Number(r.max_bot_run), spoke: !["no_words", "voicemail"].includes(String(r.end_stage)),
      lastTurn: Number(r.last_turn), turns: Number(r.turns), botLines: Number(r.bot_lines),
      durationS: Number(r.duration_s ?? 0), applied: r.applied, engaged: r.engaged, endStage: r.end_stage,
    })));
    if (rows.length < 1000) break;
  }
  return out;
}

async function ruleRates(client: SupabaseClient, scope: Scope): Promise<Rates> {
  const rows = await rpc<any[]>(client, "bot_doctor_rule_groups", args(scope));
  return {
    calls: new Map(rows.map((r) => [`${r.agent}${SEP}${r.signature}`, Number(r.n)])),
    of: await scanned(client, scope),
  };
}

async function sentenceOf(client: SupabaseClient, hit: PatternHit): Promise<string | null> {
  const id = hit.examples[0];
  if (!id) return null;
  try {
    const { data, error } = await client.from("raya_call_details")
      .select("transcript,outputs").eq("call_id", id).maybeSingle();
    if (error || !data) return null;
    const transcript = transcriptOf(data.transcript);
    if (!transcript) return null;
    const outputs = outputsOf(data.outputs);
    const names = [outputs.seeker_name, outputs.contact_name, outputs.company_name]
      .filter((v): v is string => typeof v === "string");
    return sentenceFor(transcript, hit.signature.slice("new_line:".length), { names });
  } catch { return null; }
}

async function patterns(client: SupabaseClient, scope: Scope, history: Scope | null,
  withRates: boolean, days: { from: string | null; to: string | null }): Promise<Issue[]> {
  const [now, before] = await Promise.all([stepRows(client, scope), history ? stepRows(client, history) : []]);
  const rates = withRates && history
    ? { scope: await ruleRates(client, scope), history: await ruleRates(client, history) } : undefined;
  const hits = comparePatterns(now, before, rates);
  const out: Issue[] = [];
  for (const hit of hits) {
    const line = hit.signature.startsWith("new_line:") ? await sentenceOf(client, hit) : hit.line;
    out.push({
      ...base(hit.signature, hit.agent, line, hit.calls, hit.of, { before: hit.before }),
      firstSeen: days.from, lastSeen: days.to, isNew: false, campaigns: "",
      examples: hit.examples.map((callId) => ({
        callId, at: hit.signature.startsWith("hangup:") ? "at the end" : "",
      })),
    });
  }
  return out;
}

export async function shifts(client: SupabaseClient, from: string, to: string) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.rpc("bot_doctor_daily_series", {
      p_from: shiftDay(from, -30), p_to: to,
    }).range(offset, offset + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const series = new Map<string, DayCount[]>();
  const push = (agent: string, metric: string, day: string, n: number, of: number) => {
    const key = `${agent}${SEP}${metric}`;
    series.set(key, [...(series.get(key) ?? []), { day, n, of }]);
  };
  for (const r of rows) {
    const agent = String(r.agent); const day = String(r.day);
    push(agent, "funnel:answered", day, Number(r.answered), Number(r.calls));
    push(agent, "funnel:engaged", day, Number(r.eng), Number(r.eng_of));
    push(agent, "funnel:applied", day, Number(r.app), Number(r.app_of));
    for (const outcome of WATCHED) push(agent, `outcome:${outcome}`, day, Number(r.outcomes?.[outcome] ?? 0), Number(r.out_of));
    const found = r.findings && typeof r.findings === "object" ? r.findings as Record<string, unknown> : {};
    for (const [signature, n] of Object.entries(found)) push(agent, signature, day, Number(n), Number(r.scans));
  }
  const out: { agent: string; metric: string; shift: Shift }[] = [];
  for (const [key, list] of series) {
    const shift = shiftOf(list);
    if (!shift || shift.day < from) continue;
    const split = key.indexOf(SEP);
    out.push({ agent: key.slice(0, split), metric: key.slice(split + 1), shift });
  }
  return out;
}

export async function todayShifts(client: SupabaseClient, today: string) {
  return (await shifts(client, today, today)).filter((s) => !isRetiredAgent(s.agent) && (
    s.metric.startsWith("funnel:") ||
    (s.metric.startsWith("outcome:") && s.shift.now > s.shift.before) ||
    (!s.metric.startsWith("outcome:") && priorityOf(s.metric, 1, 1) === "High")));
}

async function withStatus<T extends Issue>(client: SupabaseClient, issues: T[],
  moved: Map<string, Shift> = new Map()): Promise<T[]> {
  const statuses: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from("bot_issue_status")
      .select("signature,agent,status,fixed_on,ref,note").range(offset, offset + 999);
    if (error) throw new Error(error.message);
    statuses.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const by = new Map(statuses.map((s) => [`${s.agent}${SEP}${s.signature}`, s]));
  const out: T[] = [];
  for (const issue of issues) {
    const storedRow = by.get(`${issue.agent}${SEP}${issue.signature}`);
    const shift = moved.get(`${issue.agent}${SEP}${issue.signature}`) ?? null;
    if (!storedRow) {
      out.push({ ...issue, change: changeOf({ isNew: issue.isNew, status: issue.status, shift }) });
      continue;
    }
    const stored = { status: String(storedRow.status), fixedOn: storedRow.fixed_on };
    let first: { calls: number; of: number } | null = null;
    if (issue.kind === "Rule" && stored.status === "fix_shipped" && stored.fixedOn) {
      const rows = await rpc<any[]>(client, "bot_doctor_first_batch_after_fix", {
        p_agent: issue.agent, p_fixed_on: stored.fixedOn, p_signature: issue.signature,
      });
      if (rows[0]) first = { calls: Number(rows[0].calls), of: Number(rows[0].of) };
    }
    const status = lifecycle(stored, first, MIN_CALLS);
    const after = issue.kind === "Rule" ? afterFix(stored, first, MIN_CALLS) : NO_FIX;
    out.push({
      ...issue, open: status === "Expected" ? "Closed" : after.open,
      fixStatus: after.fixStatus, afterFix: after.afterFix, status, fixedOn: stored.fixedOn,
      ref: storedRow.ref, note: storedRow.note,
      change: changeOf({ isNew: issue.isNew, status, shift }),
    });
  }
  return out;
}

const rank = (priority: Priority) => priority === "High" ? 0 : priority === "Mid" ? 1 : 2;
const sorted = <T extends Issue>(list: T[]) => list.sort((a, b) =>
  rank(a.priority) - rank(b.priority) ||
  (a.kind === b.kind ? 0 : a.kind === "Rule" ? -1 : 1) || b.rate - a.rate || b.calls - a.calls);

export async function periodIssues(client: SupabaseClient, today: string, days: number): Promise<Issue[]> {
  const from = shiftDay(today, 1 - days);
  const scope = period(from, today);
  const history = period(shiftDay(from, -30), shiftDay(from, -1));
  const [ruleList, patternList, movedList] = await Promise.all([
    rules(client, scope, from), patterns(client, scope, history, false, { from, to: today }),
    shifts(client, from, today),
  ]);
  const has = new Set(ruleList.map((i) => `${i.agent}${SEP}${i.signature}`));
  const moved = new Map<string, Shift>(); const changed: Issue[] = [];
  for (const { agent, metric, shift } of movedList) {
    moved.set(`${agent}${SEP}${metric}`, shift); moved.set(`${agent}${SEP}shift:${metric}`, shift);
    if (has.has(`${agent}${SEP}${metric}`)) continue;
    changed.push({
      ...base(`shift:${metric}`, agent, shift.day, shift.n, shift.of, { before: shift.before }),
      firstSeen: shift.day, lastSeen: shift.day, isNew: false, campaigns: "", examples: [],
    });
  }
  const live = [...ruleList, ...patternList, ...changed].filter((i) => !isRetiredAgent(i.agent));
  return uniqueIds(sorted(await withStatus(client, live, moved)));
}

export async function campaignIssues(client: SupabaseClient, batchId: string) {
  const prevId = await previousBatch(client, batchId);
  const now = await rules(client, batch(batchId), null);
  const nowOf = [...(await scanned(client, batch(batchId))).values()].reduce((a, b) => a + b, 0);
  const prev = prevId ? await rules(client, batch(prevId), null) : [];
  const prevOf = prevId ? [...(await scanned(client, batch(prevId))).values()].reduce((a, b) => a + b, 0) : 0;
  const previousInfo = prevId ? await rpc<any[]>(client, "bot_doctor_batch_info", { p_ids: [prevId] }) : [];
  const prevName = previousInfo[0]?.name ?? null;
  const prevBy = new Map(prev.map((p) => [p.signature, p]));
  const nowSigs = new Set(now.map((p) => p.signature));
  const rows: CampaignIssue[] = now.map((p) => {
    const before = prevBy.get(p.signature);
    return { ...p, prevCalls: before?.calls ?? 0, prevOf,
      verdict: verdictOf({ n: p.calls, of: nowOf }, prevId ? { n: before?.calls ?? 0, of: prevOf } : null) };
  });
  for (const p of prev) if (!nowSigs.has(p.signature)) rows.push({
    ...p, calls: 0, of: nowOf, rate: 0, isNew: false, prevCalls: p.calls, prevOf,
    verdict: verdictOf({ n: 0, of: nowOf }, { n: p.calls, of: prevOf }),
  });
  const pats = await patterns(client, batch(batchId), prevId ? batch(prevId) : null, true, { from: null, to: null });
  for (const p of pats) rows.push({ ...p, prevCalls: 0, prevOf, verdict: "Review" });
  return {
    issues: uniqueIds(sorted(await withStatus(client, rows.filter((i) => !isRetiredAgent(i.agent))))), scanned: nowOf,
    previous: prevId ? { batchId: prevId, name: prevName, scanned: prevOf } : null,
  };
}

export async function behaviour(client: SupabaseClient, today: string, days: number): Promise<Behaviour[]> {
  const rows = await stepRows(client, period(shiftDay(today, 1 - days), today));
  const leave = whereTheyLeave(rows);
  const seqs = sequenceOutcomes(rows.map((r) => ({
    agent: r.agent, toolSeq: r.toolSeq, success: r.applied ?? r.engaged,
    leftEarly: ["no_words", "opening", "short_talk"].includes(String(r.endStage)),
  })));
  return [...leave].filter(([agent]) => !isRetiredAgent(agent))
    .map(([agent, value]) => ({ agent, leave: value, sequences: seqs.get(agent) ?? [] }))
    .sort((a, b) => b.leave.calls - a.leave.calls);
}

export async function scanVersion(client: SupabaseClient): Promise<string> {
  return await rpc<string>(client, "bot_doctor_version");
}

export async function cached<T>(client: SupabaseClient, key: string, compute: () => Promise<T>): Promise<T> {
  if (!/^(?:bot-(?:issues|behaviour)|doctor)-\d{4}-\d{2}-\d{2}-(?:1|7|30)$/.test(key)) return compute();
  const version = await scanVersion(client);
  const { data } = await client.from("bot_doctor_cache").select("version,value").eq("key", key).maybeSingle();
  if (data?.version === version) return data.value as T;
  const value = await compute();
  const { error } = await client.from("bot_doctor_cache").upsert({ key, version, value, computed_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  return value;
}

export async function issuesPage(client: SupabaseClient, today: string, days: number) {
  const [issues, steps] = await Promise.all([
    cached(client, `bot-issues-${today}-${days}`, () => periodIssues(client, today, days)),
    cached(client, `bot-behaviour-${today}-${days}`, () => behaviour(client, today, days)),
  ]);
  return { issues: issues.slice(0, 500), behaviour: steps, days };
}

export async function setIssueStatus(client: SupabaseClient, value: {
  signature: string; agent: string; status: SetStatus; fixedOn: string | null; note: string | null; ref?: string | null;
}, by: string): Promise<void> {
  const { error } = await client.from("bot_issue_status").upsert({
    signature: value.signature, agent: value.agent, status: value.status,
    fixed_on: value.status === "fix_shipped" ? value.fixedOn : null,
    note: value.note, ref: value.ref ?? null, updated_by: by, updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}
