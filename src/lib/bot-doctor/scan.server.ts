import type { SupabaseClient } from "@supabase/supabase-js";
import { sbFor } from "@/lib/db.server";
import { botLanguage, isRetiredAgent } from "./bots";
import { DETECTOR_VERSION, detect, parseTranscript, stepsOf, type Message } from "./detect";

export type ScanQueueRow = { call_id: string; agent: string; day: string | null; batch_id: string | null };
export type ScanResult = { scanned: number; findings: number; more: boolean };

export async function activeAgentNames(client: SupabaseClient): Promise<string[]> {
  const { data, error } = await client
    .from("program_agents")
    .select("name")
    .in("program", ["kkb", "dkb"])
    .limit(200);
  if (error) throw new Error(error.message);
  return [...new Set((data ?? []).map((r) => String(r.name)).filter((n) => n && !isRetiredAgent(n)))];
}

export function outputsOf(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/** Accept the source JSON string, a JSONB array, or Raya's occasional call_transcript wrapper. */
export function transcriptOf(value: unknown): Message[] | null {
  let raw = value;
  if (raw && typeof raw === "object" && !Array.isArray(raw) && "call_transcript" in raw) {
    raw = (raw as { call_transcript: unknown }).call_transcript;
  }
  if (Array.isArray(raw)) raw = JSON.stringify(raw);
  return parseTranscript(typeof raw === "string" ? raw : null);
}

export async function scanCallIssues({
  client = sbFor(),
  limit,
  deadline,
  agents,
  today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date()),
}: {
  client?: SupabaseClient;
  limit: number;
  deadline: number;
  agents?: string[];
  today?: string;
}): Promise<ScanResult> {
  const active = agents ?? await activeAgentNames(client);
  if (!active.length || Date.now() >= deadline) return { scanned: 0, findings: 0, more: false };
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);
  const queued = await client.rpc("bot_doctor_scan_queue", {
    p_version: DETECTOR_VERSION,
    p_since: since,
    p_limit: Math.min(2000, Math.max(1, Math.floor(limit))),
    p_agents: active,
  });
  if (queued.error) throw new Error(queued.error.message);
  const rows = (queued.data ?? []) as ScanQueueRow[];
  let scanned = 0;
  let findingCount = 0;

  for (let start = 0; start < rows.length && Date.now() < deadline; start += 50) {
    const page = rows.slice(start, start + 50);
    const ids = page.map((r) => r.call_id);
    const details = await client
      .from("raya_call_details")
      .select("call_id,transcript,outputs")
      .in("call_id", ids);
    if (details.error) throw new Error(details.error.message);
    const byId = new Map((details.data ?? []).map((d) => [String(d.call_id), d]));
    const findings: Record<string, unknown>[] = [];
    const steps: Record<string, unknown>[] = [];
    let failed = 0;

    for (const row of page) {
      const detail = byId.get(row.call_id);
      const transcript = transcriptOf(detail?.transcript);
      if (!transcript) { failed++; continue; }
      const outputs = outputsOf(detail?.outputs);
      const strings = (...keys: string[]) => keys.map((k) => outputs[k]).filter((v): v is string => typeof v === "string");
      const meta = {
        language: botLanguage(row.agent),
        outputs,
        names: strings("seeker_name", "contact_name", "company_name"),
      };
      const tag = { call_id: row.call_id, agent: row.agent, day: row.day, batch_id: row.batch_id };
      for (const finding of detect(transcript, meta)) findings.push({ ...tag, ...finding });
      const compact = stepsOf(transcript, meta);
      steps.push({
        ...tag,
        last_bot_hash: compact.lastBotHash || null,
        last_bot_line: compact.lastBotLine || null,
        tool_seq: compact.toolSeq || null,
        line_hashes: compact.lineHashes || null,
        tool_count: compact.toolCount,
        max_tool_repeat: compact.maxToolRepeat,
        max_bot_run: compact.maxBotRun,
        last_turn: compact.lastTurn,
        turns: compact.turns,
        bot_lines: compact.botLines,
      });
    }
    if (failed * 2 > page.length) console.warn("[bot-doctor] unparseable transcripts:", failed);
    const saved = await client.rpc("bot_doctor_save_scan", {
      p_version: DETECTOR_VERSION,
      p_ids: ids,
      p_findings: findings,
      p_steps: steps,
    });
    if (saved.error) throw new Error(saved.error.message);
    scanned += ids.length;
    findingCount += findings.length;
  }
  return { scanned, findings: findingCount, more: rows.length >= limit && scanned === rows.length };
}

export async function pruneIssueRows(client: SupabaseClient, today: string): Promise<boolean> {
  const key = `prune:${today}`;
  const claim = await client.from("bot_doctor_state").insert({ key }).select("key");
  if (claim.error) {
    if (claim.error.code === "23505") return false;
    throw new Error(claim.error.message);
  }
  if (!claim.data?.length) return false;
  try {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);
  const { error } = await client.rpc("bot_doctor_prune", { p_since: since });
  if (error) throw new Error(error.message);
  return true;
  } catch (error) {
    const { error: releaseError } = await client.from("bot_doctor_state").delete().eq("key", key);
    if (releaseError) throw new Error(`${String(error)}; claim release failed: ${releaseError.message}`);
    throw error;
  }
}
