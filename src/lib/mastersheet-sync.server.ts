// Server-only. Supabase-native KKB sync. Pulls the campaign master sheets from
// the source projects (GZB = campaign-manager, KA = campaign-manager-ka) into
// THIS project's call_rows, mapped to the same shape the old Google-Sheets sync
// produced. Upsert-only (never deletes). Never import from client code.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const OPTS = { auth: { persistSession: false, autoRefreshToken: false } } as const;
const MAX_PER_RUN = 40000;
const MASTER_COLUMNS = "id,jfc_campaign,bot_language,test_flag,phone_number,phone,name,seeker_name,call_duration_seconds,call_outcome,drop_reasom,call_answered,call_engaged,jobs_shown,applied_to_job,applications_count,intent_score,intent_score_reasoning,jobs_recommended,jobs_applied,jobs_failed_to_apply,campaign_day,call_id,raya_call_id,campaign_date,channel,campaign_name,primary_topic,user_intent";
// Columns some source sheets lack (KA has no primary_topic): dropped for that run if the source says they don't exist.
const OPTIONAL_COLUMNS = new Set(["primary_topic", "user_intent"]);
export function missingOptionalColumn(message: string): string | null {
  const col = /column kkb_mastersheet\.(\w+) does not exist/.exec(message)?.[1];
  return col && OPTIONAL_COLUMNS.has(col) ? col : null;
}

type SourceKey = "GZB" | "KA";
interface Source { key: SourceKey; url?: string; serviceKey?: string; channelDefault: string; }

function sources(): Source[] {
  return [
    {
      key: "GZB",
      url: process.env.GZB_SUPABASE_URL,
      serviceKey: process.env.GZB_SUPABASE_SERVICE_ROLE_KEY,
      channelDefault: "outbound",
    },
    {
      key: "KA",
      url: process.env.KA_SUPABASE_URL,
      serviceKey: process.env.KA_SUPABASE_SERVICE_ROLE_KEY,
      channelDefault: "outbound",
    },
  ];
}

function localClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Local sync destination is unavailable");
  return createClient(url, key, OPTS);
}

function asBool(v: unknown): boolean {
  if (v === true) return true;
  if (v === false || v == null) return false;
  const s = String(v).trim().toLowerCase();
  return s === "true" || s === "yes" || s === "y" || s === "1";
}
function asNum(v: unknown): number {
  if (v === null || v === undefined || v === "") return 0;
  const n = Number(String(v).replace(/[,%]/g, ""));
  return Number.isFinite(n) ? n : 0;
}
/** Blank or unparseable cell = null (as the Sheets sync stores it); a real 0 stays 0. */
function asNumOrNull(v: unknown): number | null {
  if (v == null || String(v).trim() === "") return null;
  const n = Number(String(v).replace(/[,%]/g, ""));
  return Number.isFinite(n) ? n : null;
}
function asArr(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (v == null) return [];
  const s = String(v).trim();
  if (s.startsWith("[")) { try { const p = JSON.parse(s); if (Array.isArray(p)) return p; } catch { /* ignore */ } }
  return s.split(/[|,;]/).map((x) => x.trim()).filter(Boolean);
}
function normDate(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^[0-9]{4,6}$/.test(s)) {
    const ms = Date.UTC(1899, 11, 30) + Number(s) * 86400000;
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }
  return s;
}
function computeRowHash(r: unknown): string {
  const str = JSON.stringify(r);
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

/** Rows once stored under the old `${source}:${id}` key now key on raya_call_id; return those stale keys. */
export function legacyFallbackKeys(rows: Array<Record<string, unknown>>, sourceKey: string): string[] {
  return rows
    .filter((m) => !String(m.call_id ?? "").trim() && String(m.raya_call_id ?? "").trim() && m.id != null && String(m.id) !== "")
    .map((m) => `${sourceKey}:${String(m.id)}`);
}

function mapMaster(m: Record<string, unknown>, src: Source, nowIso: string) {
  const region = String(m.jfc_campaign ?? "");
  const callId = String(m.call_id ?? "").trim() || String(m.raya_call_id ?? "").trim() || `${src.key}:${String(m.id ?? "")}`;
  const applied = asBool(m.applied_to_job);
  const jobsFailed = asArr(m.jobs_failed_to_apply);
  const triedToApply = applied || jobsFailed.length > 0;
  const data = {
    campaign_day: String(m.campaign_day ?? ""),
    campaign_date: normDate(m.campaign_date),
    campaign_type: String(m.campaign_name ?? ""),
    language: String(m.bot_language ?? ""),
    call_id: callId,
    phone: String(m.phone ?? m.phone_number ?? ""),
    call_duration_seconds: asNumOrNull(m.call_duration_seconds),
    call_datetime_ist: "",
    call_outcome: String(m.call_outcome ?? ""),
    call_answered: asBool(m.call_answered),
    call_engaged: asBool(m.call_engaged),
    applied_to_job: applied,
    applications_count: asNum(m.applications_count),
    jobs_shown: asBool(m.jobs_shown),
    primary_topic: String(m.primary_topic ?? ""),
    call_language: String(m.bot_language ?? ""),
    call_recording_url: "",
    final_summary: "",
    call_transcript: "",
    tried_to_apply: triedToApply,
    drop_reason: String(m.drop_reasom ?? ""),
    city_campaign: region,
    seeker_name: String(m.seeker_name ?? m.name ?? ""),
    user_intent: String(m.user_intent ?? "low"),
    jobs_recommended: asArr(m.jobs_recommended),
    jobs_applied: asArr(m.jobs_applied),
    jobs_failed_to_apply: jobsFailed,
    "Intent Score": asNum(m.intent_score),
    "Intent Score Reasoning": String(m.intent_score_reasoning ?? ""),
    raw: m,
  };
  const base = {
    program: "kkb" as const,
    connection_id: null as string | null,
    channel: String(m.channel ?? "").trim().toLowerCase() || src.channelDefault || "outbound",
    call_id: callId,
    campaign_day: String(m.campaign_day ?? ""),
    intent_score: m.intent_score == null || String(m.intent_score).trim() === "" ? null : (Number.isFinite(Number(m.intent_score)) ? asNum(m.intent_score) : null),
    call_answered: asBool(m.call_answered),
    call_engaged: asBool(m.call_engaged),
    applied_to_job: applied,
    tried_to_apply: triedToApply,
    call_status: asBool(m.call_answered) ? "answered" : "",
    job_status: "",
    new_job_posted: "",
    talent_insights_shown: "",
    phases_reached: "",
    drop_reason: String(m.drop_reasom ?? ""),
    call_outcome: String(m.call_outcome ?? ""),
    city_campaign: region,
    campaign_date: normDate(m.campaign_date),
    campaign_type: String(m.campaign_name ?? ""),
    language: String(m.bot_language ?? ""),
    phone: String(m.phone ?? m.phone_number ?? ""),
    call_duration_seconds: asNumOrNull(m.call_duration_seconds),
    applications_count: Number.isFinite(asNum(m.applications_count)) ? asNum(m.applications_count) : null,
    data,
  };
  return { ...base, row_hash: computeRowHash(base), synced_at: nowIso };
}

export interface MasterSyncResult {
  ok: boolean;
  perSource: Array<{ source: SourceKey; host: string; read: number; upserted: number; skippedTest: number; mode: "backfill" | "incremental"; done: boolean; error?: string }>;
  total: number;
  lastSyncedAt: string | null;
}

/** Pull KKB master sheets into call_rows. opts.source limits to one source (for staged runs). */
export async function performMastersheetSync(opts?: { source?: SourceKey }): Promise<MasterSyncResult> {
  const local = localClient();
  const nowIso = new Date().toISOString();
  const cutoff = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
  const result: MasterSyncResult = { ok: true, perSource: [], total: 0, lastSyncedAt: null };

  for (const src of sources()) {
    if (opts?.source && opts.source !== src.key) continue;
    const host = (src.url ?? "").replace(/^https?:\/\//, "").split(".")[0];
    if (!src.url || !src.serviceKey) {
      result.perSource.push({ source: src.key, host, read: 0, upserted: 0, skippedTest: 0, mode: "backfill", done: false, error: "missing credentials" });
      result.ok = false;
      continue;
    }
    const remote = createClient(src.url, src.serviceKey, OPTS);
    let read = 0, upserted = 0, skippedTest = 0, from = 0, err: string | undefined;
    let lastId = "", done = false;
    let mode: "backfill" | "incremental" = "backfill";
    try {
      const { error: initError } = await local.from("kkb_sync_cursor").upsert(
        { source: src.key }, { onConflict: "source", ignoreDuplicates: true },
      );
      if (initError) throw new Error(initError.message);
      const { data: cursor, error: cursorError } = await local.from("kkb_sync_cursor")
        .select("last_id,done").eq("source", src.key).single();
      if (cursorError) throw new Error(cursorError.message);
      lastId = String(cursor.last_id ?? "");
      done = cursor.done === true;
      mode = done ? "incremental" : "backfill";

      let columns = MASTER_COLUMNS;
      for (;;) {
        let query = remote.from("kkb_mastersheet").select(columns);
        if (mode === "backfill") {
          // An empty initial cursor is not a valid UUID/numeric source id.
          if (lastId) query = query.gt("id", lastId);
        } else {
          query = query.gte("campaign_date", cutoff);
        }
        const ordered = query.order("id", { ascending: true });
        const { data: rows, error } = await (mode === "backfill"
          ? ordered.limit(1000)
          : ordered.range(from, from + 999));
        const missing = error ? missingOptionalColumn(error.message) : null;
        if (missing && columns.split(",").includes(missing)) {
          columns = columns.split(",").filter((c) => c !== missing).join(",");
          continue;
        }
        if (error) { err = error.message; break; }
        const batch = (rows ?? []) as unknown as Array<Record<string, unknown>>;
        read += batch.length;
        const mappedAll = batch
          .filter((m) => { if (asBool(m.test_flag)) { skippedTest++; return false; } return true; })
          .map((m) => mapMaster(m, src, nowIso));
        // Postgres refuses an upsert that touches one row twice: keep the last source row per call_id.
        const mapped = [...new Map(mappedAll.map((r) => [r.call_id, r] as const)).values()];
        for (let i = 0; i < mapped.length; i += 500) {
          const slice = mapped.slice(i, i + 500);
          const { error: upErr } = await local.from("call_rows").upsert(slice, { onConflict: "program,call_id" });
          if (upErr) { err = upErr.message; break; }
          upserted += slice.length;
          // Remove duplicates left under the old fallback key for exactly these records.
          const stale = legacyFallbackKeys(slice.map((r) => r.data.raw), src.key);
          if (stale.length) {
            const { error: delErr } = await local.from("call_rows").delete().eq("program", "kkb").in("call_id", stale);
            if (delErr) { err = delErr.message; break; }
          }
        }
        if (err) break;
        if (mode === "backfill") {
          const last = batch.at(-1);
          if (last) {
            if (last.id == null || String(last.id) === "") throw new Error("Source page has no cursor id");
            lastId = String(last.id);
          }
          const pageDone = batch.length < 1000;
          const { error: saveError } = await local.from("kkb_sync_cursor").upsert({
            source: src.key, last_id: lastId, done: pageDone, updated_at: new Date().toISOString(),
          }, { onConflict: "source" });
          if (saveError) throw new Error(saveError.message);
          done = pageDone;
          if (done || read >= MAX_PER_RUN) break;
        } else {
          const { error: saveError } = await local.from("kkb_sync_cursor").upsert({
            source: src.key, last_id: lastId, done: true, updated_at: new Date().toISOString(),
          }, { onConflict: "source" });
          if (saveError) throw new Error(saveError.message);
          if (batch.length < 1000) break;
        }
        from += batch.length;
      }
    } catch (e) {
      err = e instanceof Error ? e.message : String(e);
    }
    if (err) result.ok = false;
    result.perSource.push({ source: src.key, host, read, upserted, skippedTest, mode, done, error: err });
    result.total += upserted;
  }

  // Record freshness only when at least one selected source completed successfully.
  result.lastSyncedAt = result.perSource.some((s) => !s.error) ? nowIso : null;
  const { count, error: countError } = await local.from("call_rows").select("*", { count: "exact", head: true }).eq("program", "kkb");
  await local.from("program_sync_state").upsert({
    program: "kkb",
    ...(result.lastSyncedAt ? { last_synced_at: result.lastSyncedAt } : {}),
    // On a failed count keep the stored row_count; this run's upserts are not the table size.
    ...(countError || count == null ? {} : { row_count: count }),
    status: result.ok ? "ok" : "partial",
    last_error: result.ok ? null : (result.perSource.find((s) => s.error)?.error ?? "sync error"),
    updated_at: nowIso,
  });

  return result;
}