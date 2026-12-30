import { createServerFn } from "@tanstack/react-start";
import { NON_REVIEWABLE_OUTCOMES } from "./review-outcomes";
import { GZB_CALLS_OR } from "./call-scope";
import {
  getCallDetail,
  readStagingCallIds,
  writeStagingHeaders,
  appendStagingRows,
  readReviewedIdsForEmail,
  readAllReviewedIds,
} from "./sheets.server";

export type ReviewDataset = "kkb" | "dkb";

// `region` ("KA" for Hubli-Dharwad scope) routes KKB call_rows reads to the KA project (esbp),
// which carries the Karnataka data. Omit region to keep the default routing (used for
// sheet_connections and the transcript_reviews client, which live on the main project).
async function sb(program?: ReviewDataset, region?: string) {
  const { sbForRead } = await import("@/lib/db.server");
  return sbForRead(program, region);
}

function normKey(h: string): string {
  return String(h ?? "").trim().toLowerCase().replace(/[\s\-]+/g, "_");
}

async function resolveSheet(
  dataset: ReviewDataset,
  channel?: string,
): Promise<{ sheet_id: string; tab_name: string | null }> {
  const client = await sb(dataset);
  const { data, error } = await client
    .from("sheet_connections")
    .select("sheet_id, tab_name, channel")
    .eq("program", dataset)
    .eq("enabled", true);
  if (error) throw new Error(`sheet_connections lookup failed: ${error.message}`);
  const rows = (data ?? []) as Array<{ sheet_id: string; tab_name: string | null; channel: string | null }>;
  if (rows.length === 0) throw new Error(`No enabled sheet connection for dataset '${dataset}'`);
  const want = channel ?? "outbound";
  const pick =
    rows.find((r) => (r.channel ?? "outbound") === want) ??
    rows.find((r) => (r.channel ?? "outbound") === "outbound") ??
    rows[0];
  return { sheet_id: pick.sheet_id, tab_name: pick.tab_name ?? null };
}

/** Ghaziabad scope on call_rows. Under cutover the read goes to the Ghaziabad-only project, whose KKB rows have no city
 *  and often no language, so every row there is in scope. Elsewhere: city Ghaziabad or Samadhan, or a Hindi call. */
async function cityFilter(dataset: string, city: string): Promise<(<Q extends { eq: (c: string, v: string) => Q; or: (f: string) => Q }>(query: Q) => Q)> {
  if (city !== "Ghaziabad") return (query) => query.eq("city_campaign", city);
  const { usesSecondProject } = await import("@/lib/db.server");
  if (usesSecondProject(dataset)) return (query) => query;
  return (query) => query.or(GZB_CALLS_OR);
}
const REVIEW_COLS = "call_id, campaign_day, campaign_date, campaign_type, language, city_campaign, call_outcome, call_duration_seconds, intent_score, drop_reason, job_status, phone, channel, data";
/** List variant: REVIEW_COLS minus the fat `data` jsonb. Selecting `data` forces
 *  Postgres to detoast every transcript just to build a list → the Review hub
 *  times out against the pipeline matview (76k+ rows). Detail fetches keep `data`. */
const REVIEW_LIST_COLS = "call_id, campaign_day, campaign_date, campaign_type, language, city_campaign, call_outcome, call_duration_seconds, intent_score, drop_reason, job_status, channel";

/** A server-function response is capped at 16 MB by the framework, and the whole
 *  KKB list is ~24 MB even without `data` — so the list is returned one slice at
 *  a time and stitched together client-side (see useReviewCalls). */
const LIST_PAGE = 1000;
const UNREVIEWABLE_SQL_LIST = [...NON_REVIEWABLE_OUTCOMES]
  .flatMap((o) => [o, o.charAt(0).toUpperCase() + o.slice(1)])
  .map((o) => `"${o}"`)
  .join(",");
const MAX_LIST_ROWS = 100000;

export interface ReviewCallsPage {
  rows: Array<Record<string, string>>;
  total: number;
  offset: number;
}

export function mapReviewRow(r: Record<string, unknown>): Record<string, string> {
  const d = (r.data ?? {}) as Record<string, unknown>;
  const raw = (d.raw ?? {}) as Record<string, unknown>;
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = d[k] ?? raw[k];
      if (v !== undefined && v !== null && String(v) !== "") return String(v);
    }
    return "";
  };
  const s = (v: unknown) => (v != null ? String(v) : "");
  return {
    call_id: s(r.call_id),
    job_id: pick("job_id"),
    campaign_day: s(r.campaign_day),
    campaign_date: s(r.campaign_date),
    campaign_type: s(r.campaign_type),
    language: s(r.language),
    city_campaign: s(r.city_campaign),
    call_outcome: s(r.call_outcome),
    call_duration_seconds: s(r.call_duration_seconds),
    // The hub list omits `data` (too slow to detoast), so fall back to the campaign date.
    call_datetime_ist: pick("call_datetime_ist") || s(r.campaign_date),
    intent_score: s(r.intent_score),
    drop_reason: s(r.drop_reason),
    job_status: s(r.job_status),
    channel: r.channel != null ? String(r.channel) : "outbound",
    call_recording_url: "",
  };
}

/** KKB without a city filter under cutover: the routed project has Ghaziabad only, Hubli lives in the KA project. */
async function hubliElsewhere(dataset: ReviewDataset, cityCampaign: string | undefined): Promise<boolean> {
  if (dataset !== "kkb" || cityCampaign || !process.env.KA_SUPABASE_SERVICE_ROLE_KEY) return false;
  const { usesSecondProject } = await import("@/lib/db.server");
  return usesSecondProject(dataset);
}

/** One slice of the Review hub list. `total` is the full row count for the
 *  dataset, so the caller knows how many slices remain. */
export const fetchReviewCalls = createServerFn({ method: "GET" })
  // kaProject: the Hubli slice from the KA project; empty unless Hubli lives there (see hubliElsewhere).
  .inputValidator((data: { dataset: ReviewDataset; offset?: number; limit?: number; cityCampaign?: string; dateFrom?: string; kaProject?: boolean }) => data)
  .handler(async ({ data }): Promise<ReviewCallsPage> => {
    const { campaignReadScope } = await import("./blue-dots-auth.server");
    let scope = await campaignReadScope({ cityCampaign: undefined as string | undefined, dateFrom: undefined as string | undefined, ...data });
    if (data.kaProject) {
      if (!(await hubliElsewhere(scope.dataset, scope.cityCampaign))) return { rows: [], total: 0, offset: data.offset ?? 0 };
      scope = { ...scope, cityCampaign: "Hubli-Dharwad" };
    }
    data = scope;
    const region = scope.cityCampaign === "Hubli-Dharwad" ? "KA" : undefined;
    const client = await sb(data.dataset, region);
    const offset = Math.max(0, Math.floor(data.offset ?? 0));
    const limit = Math.min(Math.max(1, Math.floor(data.limit ?? LIST_PAGE)), MAX_LIST_ROWS);
    let query = client
      .from("call_rows")
      // Only the first slice needs the (slow) exact count: the client reads total from slice 0.
      .select(REVIEW_LIST_COLS, offset === 0 ? { count: "exact" } : undefined)
      .eq("program", data.dataset);
    if (scope.cityCampaign) query = (await cityFilter(scope.dataset, scope.cityCampaign))(query);
    if (scope.dateFrom) query = query.gte("campaign_date", scope.dateFrom);
    // The hub drops calls with no conversation; most rows are those, so skip them here.
    // Exact-match only: other spellings still arrive and the page filters them as before.
    query = query.or(`call_outcome.is.null,call_outcome.not.in.(${UNREVIEWABLE_SQL_LIST})`);
    const { data: batch, error, count } = await query
      // id is unique so offset slices are stable; call_id is not.
      .order("id", { ascending: true })
      .range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    const rows = ((batch ?? []) as unknown as Array<Record<string, unknown>>).map(mapReviewRow);
    return { rows, total: count ?? offset + rows.length, offset };
  });

/** Targeted fetch for a cohort: chunks of 150 ids, at most 5 chunks in flight. */
export const fetchReviewCallsByIds = createServerFn({ method: "GET" })
  .inputValidator((data: { dataset: ReviewDataset; ids: string[]; cityCampaign?: string; dateFrom?: string }) => data)
  .handler(async ({ data }): Promise<Array<Record<string, string>>> => {
    const { campaignReadScope } = await import("./blue-dots-auth.server");
    const scope = await campaignReadScope({ cityCampaign: undefined as string | undefined, dateFrom: undefined as string | undefined, ...data });
    data = scope;
    const ids = Array.from(new Set((data.ids ?? []).map((x) => String(x ?? "").trim()).filter(Boolean)));
    if (ids.length === 0) return [];
    const region = scope.cityCampaign === "Hubli-Dharwad" ? "KA" : undefined;
    const client = await sb(data.dataset, region);
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
    const rows: Record<string, unknown>[] = [];
    let next = 0;
    const worker = async () => {
      while (next < chunks.length) {
        const chunk = chunks[next++];
        let query = client
          .from("call_rows")
          .select(REVIEW_LIST_COLS)
          .eq("program", data.dataset)
          .in("call_id", chunk);
        if (scope.cityCampaign) query = (await cityFilter(scope.dataset, scope.cityCampaign))(query);
        if (scope.dateFrom) query = query.gte("campaign_date", scope.dateFrom);
        const { data: batch, error } = await query;
        if (error) throw new Error(error.message);
        rows.push(...((batch ?? []) as unknown as Record<string, unknown>[]));
      }
    };
    await Promise.all(Array.from({ length: Math.min(5, chunks.length) }, worker));
    if (await hubliElsewhere(data.dataset, scope.cityCampaign)) {
      // Ids not in the routed project may be Hubli calls in the KA project.
      const found = new Set(rows.map((r) => String(r.call_id ?? "")));
      const missing = ids.filter((id) => !found.has(id));
      const ka = await sb(data.dataset, "KA");
      for (let i = 0; i < missing.length; i += 150) {
        let query = ka.from("call_rows").select(REVIEW_LIST_COLS).eq("program", data.dataset)
          .eq("city_campaign", "Hubli-Dharwad").in("call_id", missing.slice(i, i + 150));
        if (scope.dateFrom) query = query.gte("campaign_date", scope.dateFrom);
        const { data: batch, error } = await query;
        if (error) throw new Error(error.message);
        rows.push(...((batch ?? []) as unknown as Record<string, unknown>[]));
      }
    }
    const out = new Map<string, Record<string, string>>();
    for (const r of rows) {
      const m = mapReviewRow(r);
      if (!out.has(m.call_id)) out.set(m.call_id, m);
    }
    return Array.from(out.values());
  });

/** Single-call fetch for the transcript review page — avoids loading the whole table. */
export const fetchReviewCall = createServerFn({ method: "GET" })
  .inputValidator((data: { dataset: ReviewDataset; callId: string }) => data)
  .handler(async ({ data }): Promise<Record<string, string> | null> => (await loadReviewCall(data)).row);

/** One call row under the caller's read scope (VoiceEra, Ghaziabad logins). `dataset` is the scoped dataset. */
async function loadReviewCall(data: { dataset: ReviewDataset; callId: string }): Promise<{ dataset: ReviewDataset; row: Record<string, string> | null }> {
    const { campaignReadScope } = await import("./blue-dots-auth.server");
    const scope = await campaignReadScope({ cityCampaign: undefined as string | undefined, dateFrom: undefined as string | undefined, ...data });
    data = scope;
    const found = (row: Record<string, string> | null) => ({ dataset: scope.dataset, row });
    const region = scope.cityCampaign === "Hubli-Dharwad" ? "KA" : undefined;
    const client = await sb(data.dataset, region);
    const inCity = scope.cityCampaign ? await cityFilter(scope.dataset, scope.cityCampaign) : null;
    const scopedQuery = () => {
      let query = client.from("call_rows").select(REVIEW_COLS)
        .eq("program", data.dataset).eq("call_id", data.callId);
      if (inCity) query = inCity(query);
      if (scope.dateFrom) query = query.gte("campaign_date", scope.dateFrom);
      return query;
    };
    const { data: row, error } = await scopedQuery().maybeSingle();
    // Preserve the bounded duplicate-call fallback, but never hide real database failures.
    if (error && error.code !== "PGRST116") throw new Error(error.message);
    if (error) {
      const { data: rows, error: fallbackError } = await scopedQuery().limit(1);
      if (fallbackError) throw new Error(fallbackError.message);
      const first = rows?.[0] as Record<string, unknown> | undefined;
      return found(first ? mapReviewRow(first) : null);
    }
    if (!row) {
      if (!(await hubliElsewhere(data.dataset, scope.cityCampaign))) return found(null);
      // Not in the routed project: a Hubli call lives in the KA project.
      const ka = await sb(data.dataset, "KA");
      const { data: kaRows, error: kaError } = await ka.from("call_rows").select(REVIEW_COLS)
        .eq("program", data.dataset).eq("call_id", data.callId).eq("city_campaign", "Hubli-Dharwad").limit(1);
      if (kaError) throw new Error(kaError.message);
      const first = kaRows?.[0] as Record<string, unknown> | undefined;
      return found(first ? mapReviewRow(first) : null);
    }
    return found(mapReviewRow(row as unknown as Record<string, unknown>));
}

export const fetchCallDetail = createServerFn({ method: "GET" })
  // cityCampaign only routes the read (Hubli-Dharwad -> KA project); campaignReadScope still forces scoped logins.
  .inputValidator((data: { dataset: ReviewDataset; callId: string; cityCampaign?: string }) => data)
  .handler(async ({ data }) => {
    // Phone numbers in transcripts are masked here so they never reach the browser.
    const { maskPhonesInText } = await import("./mask-phone");
    const res = await loadCallDetail(data);
    if (!res) return res;
    return { ...res, call_transcript: maskPhonesInText(res.call_transcript ?? ""), final_summary: maskPhonesInText(res.final_summary ?? "") };
  });

type MasterSource = "ka" | "routed" | "gzb";

/** Projects to search for a call's <dataset>_mastersheet row, in order, one per distinct URL.
 *  Hubli-Dharwad KKB lives on the KA project; everything else on the routed project (or GZB). */
export function masterSources(o: { dataset: ReviewDataset; cityCampaign?: string | null; routedUrl?: string; gzbUrl?: string; kaUrl?: string }): MasterSource[] {
  const order: Array<[MasterSource, string | undefined]> = [["routed", o.routedUrl], ["gzb", o.gzbUrl]];
  if (o.dataset === "kkb") {
    if (o.cityCampaign === "Hubli-Dharwad") order.unshift(["ka", o.kaUrl]);
    else order.push(["ka", o.kaUrl]); // legacy: KKB calls without a known city were looked up on KA
  }
  const seen = new Set<string>();
  const out: MasterSource[] = [];
  for (const [src, url] of order) {
    if (!url && src !== "routed") continue;
    const k = (url ?? "").replace(/\/+$/, "");
    if (k && seen.has(k)) continue;
    if (k) seen.add(k);
    out.push(src);
  }
  return out;
}

/** True for PostgREST/Postgres "table or column does not exist" errors: the master table is
 *  simply not on this project, so the caller falls through to the next source. */
export function isMissingRelation(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false;
  return ["42P01", "42703", "PGRST204", "PGRST205"].includes(String(e.code ?? "")) || /does not exist|could not find/i.test(String(e.message ?? ""));
}

type MasterRow = { call_transcript?: unknown; call_summary?: unknown; call_recording_url?: unknown };

async function findMasterRow(client: Awaited<ReturnType<typeof sb>>, dataset: ReviewDataset, callId: string): Promise<MasterRow | null> {
  const columns = "call_transcript, call_summary, call_recording_url";
  for (const idCol of dataset === "kkb" ? ["call_id", "raya_call_id"] : ["call_id"]) {
    const { data, error } = await client.from(`${dataset}_mastersheet`).select(columns).eq(idCol, callId).limit(1);
    if (error) {
      // Missing table/column = not on this project. Other errors: log and keep looking (sheet is last).
      if (!isMissingRelation(error)) console.error(`[fetchCallDetail] ${dataset}_mastersheet lookup failed:`, error.message);
      continue;
    }
    const match = (data as MasterRow[] | null)?.[0];
    // A row without transcript or recording is no answer: keep searching (other id column, project, sheet).
    if (match && (String(match.call_transcript ?? "").trim() || String(match.call_recording_url ?? "").trim())) return match;
  }
  return null;
}

async function loadCallDetail(data: { dataset: ReviewDataset; callId: string; cityCampaign?: string }) {
  {
    const { campaignReadScope } = await import("./blue-dots-auth.server");
    const scope = await campaignReadScope({ cityCampaign: undefined as string | undefined, dateFrom: undefined as string | undefined, ...data });
    data = scope;
    const region = scope.cityCampaign === "Hubli-Dharwad" ? "KA" : undefined;
    const client = await sb(data.dataset, region);
    let query = client.from("call_rows").select("channel, city_campaign, data")
      .eq("program", data.dataset).eq("call_id", data.callId);
    if (scope.cityCampaign) query = (await cityFilter(scope.dataset, scope.cityCampaign))(query);
    if (scope.dateFrom) query = query.gte("campaign_date", scope.dateFrom);
    let { data: row, error } = await query.order("id", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    if (!row && await hubliElsewhere(data.dataset, scope.cityCampaign)) {
      // Under cutover the routed project holds Ghaziabad only; a Hubli call's transcript is in the KA project.
      const ka = await sb(data.dataset, "KA");
      ({ data: row, error } = await ka.from("call_rows").select("channel, city_campaign, data")
        .eq("program", data.dataset).eq("call_id", data.callId).order("id", { ascending: false }).limit(1).maybeSingle());
      if (error) throw new Error(error.message);
    }
    if (scope.cityCampaign && !row) throw new Error("Call is outside your scope");

    // Prefer Supabase: the pipeline stores transcript/recording (and sometimes a
    // summary) inside call_rows.data. Tolerant to key naming across sources.
    const d = ((row as Record<string, unknown> | null)?.data ?? {}) as Record<string, unknown>;
    const raw = (d.raw ?? {}) as Record<string, unknown>;
    const pick = (...keys: string[]): string => {
      for (const k of keys) {
        const v = (d as Record<string, unknown>)[k] ?? (raw as Record<string, unknown>)[k];
        if (v != null && String(v).trim() !== "") return String(v);
      }
      return "";
    };
    const transcript = pick("call_transcript", "transcript");
    const recording = pick("call_recording_url", "recording_url", "call_recording", "recording");
    const summary = pick("final_summary", "summary", "call_summary", "ai_summary");
    if (transcript || recording) {
      return { call_transcript: transcript, final_summary: summary, call_recording_url: recording, effectiveTab: "supabase" };
    }

    // Lean syncs leave the heavy fields in <dataset>_mastersheet. Search the project that holds
    // the call: Hubli-Dharwad KKB -> KA project; otherwise the routed project, then GZB if separate.
    const rowCity = ((row as Record<string, unknown> | null)?.city_campaign as string | undefined) ?? scope.cityCampaign;
    const { usesSecondProject, upProjectEnv } = await import("@/lib/db.server");
    const kaUrl = process.env.KA_SUPABASE_URL;
    const gzbUrl = process.env.GZB_SUPABASE_URL;
    const routedUrl = region === "KA" && kaUrl && process.env.KA_SUPABASE_SERVICE_ROLE_KEY ? kaUrl
      : usesSecondProject(data.dataset) ? upProjectEnv().url : process.env.SUPABASE_URL;
    for (const source of masterSources({ dataset: data.dataset, cityCampaign: rowCity, routedUrl, gzbUrl, kaUrl })) {
      let master = client;
      if (source !== "routed") {
        const key = source === "ka" ? process.env.KA_SUPABASE_SERVICE_ROLE_KEY : process.env.GZB_SUPABASE_SERVICE_ROLE_KEY;
        if (!key) continue;
        const { createClient } = await import("@supabase/supabase-js");
        master = createClient((source === "ka" ? kaUrl : gzbUrl)!, key, { auth: { persistSession: false, autoRefreshToken: false } });
      }
      const match = await findMasterRow(master, data.dataset, data.callId);
      if (match) return { call_transcript: String(match.call_transcript ?? ""), final_summary: String(match.call_summary ?? ""), call_recording_url: String(match.call_recording_url ?? ""), effectiveTab: source === "ka" ? "ka_master" : "master" };
    }

    // Fallback: heavy columns still only in the sheet (older calls / summary).
    const channel = ((row as Record<string, unknown> | null)?.channel as string | undefined) ?? "outbound";
    const sheetClient = await sb(data.dataset);
    const { data: sheets, error: sheetError } = await sheetClient.from("sheet_connections")
      .select("sheet_id, tab_name, channel").eq("program", data.dataset).eq("enabled", true)
      .order("created_at", { ascending: true });
    if (sheetError) throw new Error(`Could not read transcript sheet connections: ${sheetError.message}`);
    const ordered = [...(sheets ?? [])].sort((a, b) =>
      Number((b.channel ?? "outbound") === channel) - Number((a.channel ?? "outbound") === channel));
    let readFailed = false;
    for (const sheet of ordered) {
      try {
        const detail = await getCallDetail(sheet.sheet_id, sheet.tab_name ?? undefined, data.callId);
        if (detail) return detail;
      } catch (e) {
        readFailed = true;
        console.error("[fetchCallDetail] sheet fallback failed:", e);
      }
    }
    // One broken sheet must not hide what Supabase already holds; fail only when there is nothing to show.
    if (readFailed && !transcript && !summary) throw new Error("Could not read one or more transcript sheets. Please retry.");
    return { call_transcript: transcript, final_summary: summary, call_recording_url: recording, effectiveTab: "supabase" };
  }
}

async function loadScopedReviewMap(scope: { dataset: ReviewDataset; cityCampaign: string; dateFrom?: string }) {
  type Row = { call_id: string | null; job_id: string | null; reviewer_email: string | null };
  const region = scope.cityCampaign === "Hubli-Dharwad" ? "KA" : undefined;
  const client = await sb(scope.dataset, region);
  const reviewClient = await sb();
  // Reviews are few; scoped call_rows are many. Read the reviews first, then keep only those
  // whose call_id is a call inside the scope (same city/date filter as every scoped read).
  const reviews: Row[] = [];
  for (let from = 0; ; ) {
    const { data: batch, error } = await reviewClient.from("transcript_reviews")
      .select("call_id, job_id, reviewer_email").eq("dataset", scope.dataset) // scope is enforced by the call_rows check below; a review row may lack city
      .order("id", { ascending: true }).range(from, from + 999);
    if (error) throw new Error(error.message);
    if (!batch?.length) break;
    reviews.push(...(batch as Row[]));
    from += batch.length;
  }
  const ids = Array.from(new Set(reviews.map(r => r.call_id).filter((id): id is string => typeof id === "string" && id !== "")));
  const inScope = new Set<string>();
  const inCity = await cityFilter(scope.dataset, scope.cityCampaign);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
  let next = 0;
  // 5 parallel workers, same as the targeted call fetch, instead of one round trip at a time.
  const worker = async () => {
    while (next < chunks.length) {
      const chunk = chunks[next++];
      let query = client.from("call_rows").select("call_id").eq("program", scope.dataset);
      query = inCity(query);
      if (scope.dateFrom) query = query.gte("campaign_date", scope.dateFrom);
      const { data: calls, error } = await query.in("call_id", chunk);
      if (error) throw new Error(error.message);
      for (const c of (calls ?? []) as Array<{ call_id: string | null }>) if (c.call_id) inScope.add(c.call_id);
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, chunks.length) }, worker));
  return reviews.filter(r => r.call_id != null && inScope.has(r.call_id));
}

export const fetchReviewMap = createServerFn({ method: "GET" }).handler(async () => {
  const { campaignReadScope } = await import("./blue-dots-auth.server");
  const scope = await campaignReadScope({ cityCampaign: undefined as string | undefined, dateFrom: undefined as string | undefined, dataset: "dkb" as ReviewDataset });
  if (scope.cityCampaign) {
    // VoiceEra is forced to KKB; the Ghaziabad logins see both programs.
    const cityCampaign = scope.cityCampaign;
    const datasets = Array.from(new Set<ReviewDataset>(["kkb", scope.dataset]));
    return (await Promise.all(datasets.map((dataset) => loadScopedReviewMap({ dataset, cityCampaign, dateFrom: scope.dateFrom })))).flat();
  }
  const client = await sb();
  type Row = { call_id: string | null; job_id: string | null; reviewer_email: string | null };
  const out: Row[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await client
      .from("transcript_reviews")
      .select("call_id, job_id, reviewer_email")
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const b = (data ?? []) as Row[];
    if (b.length === 0) break;
    out.push(...b);
    from += b.length;
  }
  return out;
});

export const fetchReviewedCallIds = createServerFn({ method: "GET" })
  .inputValidator((data: { email: string; program?: ReviewDataset }) => data)
  .handler(async ({ data }): Promise<string[]> => {
    const { requireSessionRead } = await import("./write-auth.server");
    const email = await requireSessionRead();
    const client = await sb();
    const ids = new Set<string>();
    // 1) Supabase transcript_reviews (paginated past the ~1000-row cap)
    let from = 0;
    while (true) {
      const { data: batch, error } = await client
        .from("transcript_reviews")
        .select("call_id, job_id")
        .eq("reviewer_email", email)
        .order("call_id", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      const rows = batch ?? [];
      for (const r of rows as Array<{ call_id: string | null; job_id: string | null }>) {
        if (r.call_id) ids.add(String(r.call_id));
        if (r.job_id) ids.add(String(r.job_id));
      }
      if (rows.length === 0) break;
      from += rows.length;
    }
    // 2) Master sheet "Feedback Responses" tab (durable append-only log). Never throws.
    if (data.program) {
      try {
        const { sheet_id } = await resolveSheet(data.program);
        const sheetIds = await readReviewedIdsForEmail(sheet_id, "Feedback Responses", email);
        for (const v of sheetIds) ids.add(v);
      } catch { /* ignore */ }
    }
    return Array.from(ids);
  });

/** Every call_id/job_id reviewed by ANY reviewer for a program (DB ∪ sheet). */
export const fetchAllReviewedCallIds = createServerFn({ method: "GET" })
  .inputValidator((data: { program: ReviewDataset }) => {
    if (data.program !== "kkb" && data.program !== "dkb") throw new Error("Invalid program");
    return data;
  })
  .handler(async ({ data }): Promise<string[]> => {
    const { campaignReadScope } = await import("./blue-dots-auth.server");
    const scope = await campaignReadScope({ dataset: data.program, cityCampaign: undefined as string | undefined, dateFrom: undefined as string | undefined });
    if (scope.cityCampaign) {
      const reviews = await loadScopedReviewMap({ dataset: scope.dataset, cityCampaign: scope.cityCampaign, dateFrom: scope.dateFrom });
      return Array.from(new Set(reviews.flatMap(r => r.call_id ? [r.call_id] : [])));
    }
    const client = await sb();
    const ids = new Set<string>();
    // 1) Supabase transcript_reviews for this program (+ legacy null-dataset rows), paginated.
    let from = 0;
    while (true) {
      const { data: batch, error } = await client
        .from("transcript_reviews")
        .select("call_id, job_id")
        .or(`dataset.eq.${data.program},dataset.is.null`)
        .order("call_id", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      const rows = batch ?? [];
      for (const r of rows as Array<{ call_id: string | null; job_id: string | null }>) {
        if (r.call_id) ids.add(String(r.call_id));
        if (r.job_id) ids.add(String(r.job_id));
      }
      if (rows.length === 0) break;
      from += rows.length;
    }
    // 2) Master sheet "Feedback Responses" tab (all reviewers). Never throws.
    try {
      const { sheet_id } = await resolveSheet(data.program);
      const sheetIds = await readAllReviewedIds(sheet_id, "Feedback Responses");
      for (const v of sheetIds) ids.add(v);
    } catch { /* ignore */ }
    return Array.from(ids);
  });

export const fetchExistingReviews = createServerFn({ method: "GET" })
  .inputValidator((data: { callId?: string | null; jobId?: string | null; dataset?: ReviewDataset }) => data)
  .handler(async ({ data }) => {
    const client = await sb();
    const callId = (data.callId ?? "").trim();
    const jobId = (data.jobId ?? "").trim();
    const { campaignReadScope } = await import("./blue-dots-auth.server");
    const scope = await campaignReadScope({ dataset: (data.dataset === "dkb" ? "dkb" : "kkb") as ReviewDataset, cityCampaign: undefined as string | undefined, dateFrom: undefined as string | undefined });
    if (scope.cityCampaign) {
      if (!callId) return [];
      const source = await sb(scope.dataset, scope.cityCampaign === "Hubli-Dharwad" ? "KA" : undefined);
      let callQuery = source.from("call_rows").select("call_id").eq("program", scope.dataset);
      callQuery = (await cityFilter(scope.dataset, scope.cityCampaign))(callQuery);
      if (scope.dateFrom) callQuery = callQuery.gte("campaign_date", scope.dateFrom);
      const { data: calls, error } = await callQuery.eq("call_id", callId).limit(1);
      if (error) throw new Error(error.message);
      if (!calls?.length) return [];
    }
    let query = client
      .from("transcript_reviews")
      .select(
        "reviewer_email, reviewer_name, overall_rating, quantitative_issues, reviewer_notes, turn_flags, created_at",
      )
      .order("created_at", { ascending: false });
    if (callId) {
      query = query.eq("call_id", callId);
    } else if (jobId) {
      query = query.eq("job_id", jobId);
    } else {
      return [];
    }
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export interface ReviewInput {
  job_id?: string | null;
  call_id?: string | null;
  reviewer_email: string;
  reviewer_name?: string | null;
  company_name?: string | null;
  campaign_day?: string | null;
  campaign_type?: string | null;
  language?: string | null;
  city_campaign?: string | null;
  contact_phone?: string | null;
  call_outcome?: string | null;
  job_status_in_master?: string | null;
  review_type?: string | null;
  quantitative_issues?: string | null;
  turn_flags?: string | null;
  overall_rating?: number | null;
  reviewer_notes?: string | null;
  summary_match?: string | null;
  job_status_correct?: string | null;
  output_fields_accurate?: string | null;
  dataset: ReviewDataset;
}

const FEEDBACK_COLUMNS = [
  "timestamp",
  "reviewer_email",
  "reviewer_name",
  "campaign_day",
  "campaign_type",
  "language",
  "city_campaign",
  "company_name",
  "contact_phone",
  "job_id",
  "call_id",
  "call_outcome",
  "job_status_in_master",
  "quantitative_issues",
  "turn_flags",
  "overall_rating",
  "reviewer_notes",
  "review_type",
  "dataset",
];

export const submitReview = createServerFn({ method: "POST" })
  .inputValidator((data: { review: ReviewInput }) => data)
  .handler(async ({ data }) => {
    const { requireWriteAccess } = await import("./write-auth.server");
    const reviewerEmail = await requireWriteAccess();
    const { checkReviewFields } = await import("./review-fields");
    const problem = checkReviewFields(data.review);
    if (problem) throw new Error(problem);
    const review: ReviewInput = { review_type: "transcript", ...data.review, company_name: "", reviewer_email: reviewerEmail, reviewer_name: reviewerEmail, contact_phone: null };
    // Reload the call under the reviewer's read scope; call metadata comes from the server row, not the browser.
    const { dataset, row: call } = await loadReviewCall({ dataset: review.dataset, callId: String(review.call_id ?? "").trim() });
    if (!call) throw new Error("Call not found or outside your scope");
    Object.assign(review, {
      dataset, call_id: call.call_id, job_id: call.job_id || call.call_id,
      campaign_day: call.campaign_day, campaign_type: call.campaign_type, language: call.language,
      city_campaign: call.city_campaign, call_outcome: call.call_outcome, job_status_in_master: call.job_status,
    });
    // The phone never travels through the browser: read it here for the review row and sheet.
    if (review.call_id) {
      try {
        const { callRowsRegion } = await import("./review-fields");
        const calls = await sb(review.dataset, callRowsRegion(review.city_campaign));
        const { data: callRow, error: phoneError } = await calls.from("call_rows").select("phone")
          .eq("program", review.dataset).eq("call_id", review.call_id).limit(1).maybeSingle();
        if (phoneError) console.error("[submitReview] phone lookup failed:", phoneError.message);
        review.contact_phone = callRow?.phone != null ? String(callRow.phone) : null;
      } catch (e) {
        console.error("[submitReview] phone lookup failed:", e);
      }
    }
    const client = await sb();
    const { error } = await client
      .from("transcript_reviews")
      .upsert(review as unknown as Record<string, unknown>, {
        onConflict: "call_id,reviewer_email",
      });
    if (error) throw new Error(error.message);

    // Append to master sheet's "Feedback Responses" tab. Never fail the DB write on a sheet hiccup.
    try {
      const { sheet_id } = await resolveSheet(review.dataset);
      const tab = "Feedback Responses";
      const state = await readStagingCallIds(sheet_id, tab);
      if (!state.hasHeaders) {
        await writeStagingHeaders(sheet_id, tab, FEEDBACK_COLUMNS);
      }
      const timestamp = new Date().toISOString();
      const rec: Record<string, unknown> = { ...(review as unknown as Record<string, unknown>), timestamp };
      const row = FEEDBACK_COLUMNS.map((c) => {
        const v = rec[c];
        return v === null || v === undefined ? "" : String(v);
      });
      await appendStagingRows(sheet_id, tab, [row]);
    } catch (e) {
      console.error("[submitReview] sheet append failed:", e);
    }

    return { ok: true };
  });
