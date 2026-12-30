import { createServerFn } from "@tanstack/react-start";
import { isResultsPilot } from "@/auth/permissions";

async function sb() {
  const { sbForAuth } = await import("@/lib/db.server");
  return sbForAuth();
}

export interface CampaignRequestInput {
  program: string;
  agent_id: string;
  agent_name?: string | null;
  batch_name: string;
  campaign_day?: string | null;
  campaign_date?: string | null;
  campaign_type?: string | null;
  region?: string | null;
  language?: string | null;
  city_campaign?: string | null;
  channel?: string | null;
  source?: string | null;
  cohort_intent?: string | null;
  cohort_filters?: Record<string, unknown> | null;
  contacts: Array<Record<string, unknown>>;
  contact_count?: number | null;
  schedule?: Record<string, unknown> | null;
  concurrency?: number | null;
  max_retries?: number | null;
  retry_after_hrs?: number | null;
  selected_statuses?: string[] | null;
  requested_by?: string | null;
  note?: string | null;
}

const MAX_REQUEST_CONTACTS = 20000;
const inRange = (v: number | null | undefined, min: number, max: number) =>
  v == null || (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max);

export const submitCampaignRequest = createServerFn({ method: "POST" })
  .inputValidator((data: { request: CampaignRequestInput }) => {
    const r = data?.request;
    if (!r || (r.program !== "kkb" && r.program !== "dkb")) throw new Error("Unknown program.");
    if (r.schedule) {
      const s = r.schedule;
      if (!Array.isArray(s.days) || s.days.length === 0) throw new Error("Pick at least one day of the week.");
      if (typeof s.start_time !== "string" || typeof s.end_time !== "string" || !s.start_time || !s.end_time || s.start_time >= s.end_time)
        throw new Error("End time must be after start time.");
    }
    if (!inRange(r.concurrency, 1, 20)) throw new Error("Concurrency must be between 1 and 20.");
    if (!inRange(r.max_retries, 0, 10)) throw new Error("Max retries must be between 0 and 10.");
    if (!inRange(r.retry_after_hrs, 0, 168)) throw new Error("Retry after must be between 0 and 168 hours.");
    if (!Array.isArray(r.contacts ?? []) || (r.contacts?.length ?? 0) > MAX_REQUEST_CONTACTS) {
      throw new Error(`A request can hold at most ${MAX_REQUEST_CONTACTS} contacts.`);
    }
    return data;
  })
  .handler(async ({ data }): Promise<{ ok: boolean; id: string | null }> => {
    const { requireWriteAccess } = await import("./write-auth.server");
    const requestedBy = await requireWriteAccess();
    const r = data.request;
    if (!r.agent_id) throw new Error("Missing agent.");
    if (r.source !== "pick" && !r.contacts?.length) throw new Error("No contacts to request.");
    const client = await sb();
    const row = {
      program: r.program, agent_id: r.agent_id, agent_name: r.agent_name ?? null,
      batch_name: r.batch_name, campaign_day: r.campaign_day ?? null, campaign_date: r.campaign_date ?? null,
      campaign_type: r.campaign_type ?? null, region: r.region ?? null, language: r.language ?? null,
      city_campaign: r.city_campaign ?? null, channel: r.channel ?? "outbound",
      source: r.source ?? null, cohort_intent: r.cohort_intent ?? null, cohort_filters: r.cohort_filters ?? null,
      contacts: r.contacts ?? [], contact_count: r.contact_count ?? (r.contacts?.length ?? 0), schedule: r.schedule ?? null,
      concurrency: r.concurrency ?? null, max_retries: r.max_retries ?? null, retry_after_hrs: r.retry_after_hrs ?? null,
      selected_statuses: r.selected_statuses ?? null, requested_by: requestedBy, status: "pending",
      note: r.note ?? null,
    };
    const { data: ins, error } = await client.from("campaign_requests").insert(row).select("id").single();
    if (error) throw new Error(error.message);
    return { ok: true, id: (ins as { id: string }).id };
  });

export const listCampaignRequests = createServerFn({ method: "GET" })
  .inputValidator((data: { status?: string; program?: string }) => data)
  .handler(async ({ data }) => {
    // Every city's requests (with requester emails): admins and the Results pilot only.
    const { requireAdmin, requireSessionRead, verifySessionEmail } = await import("./write-auth.server");
    let email: string;
    try { email = await verifySessionEmail(); } catch { throw new Error("Unauthorized"); }
    if (isResultsPilot(email)) await requireSessionRead();
    else await requireAdmin();
    const client = await sb();
    const readPage = (from: number) => {
      let q = client.from("campaign_requests")
        .select("id,created_at,updated_at,program,agent_id,agent_name,batch_name,campaign_day,campaign_date,campaign_type,region,language,city_campaign,channel,source,cohort_intent,cohort_filters,contact_count,schedule,concurrency,max_retries,retry_after_hrs,selected_statuses,requested_by,status,reviewer_email,batch_id,decline_reason,note")
        .order("created_at", { ascending: false })
        .order("id");
      if (data?.status) q = q.eq("status", data.status);
      if (data?.program) q = q.eq("program", data.program);
      return q.range(from, from + 999);
    };
    const rows: NonNullable<Awaited<ReturnType<typeof readPage>>["data"]> = [];
    // PostgREST caps a read at 1,000 rows: page with a stable order until an empty page.
    for (let from = 0; ; ) {
      const { data: page, error } = await readPage(from);
      if (error) throw new Error(error.message);
      if (!page || page.length === 0) break;
      rows.push(...page);
      from += page.length;
    }
    return rows;
  });

export const updateCampaignRequest = createServerFn({ method: "POST" })
  .inputValidator((data: { id: string; patch: Record<string, unknown> }) => data)
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { requireWriteAccess } = await import("./write-auth.server");
    await requireWriteAccess();
    const client = await sb();
    const allowed = ["schedule", "concurrency", "max_retries", "retry_after_hrs", "selected_statuses", "batch_name", "campaign_day", "campaign_date"];
    const patch: Record<string, unknown> = {};
    for (const k of allowed) if (k in data.patch) patch[k] = (data.patch as Record<string, unknown>)[k];
    patch["updated_at"] = new Date().toISOString();
    const { error } = await client.from("campaign_requests").update(patch).eq("id", data.id).eq("status", "pending");
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// The statuses a pending request can move to (see requestKind in pilot-calendar.ts).
const REQUEST_STATUSES = new Set(["approved", "declined", "rejected", "launched", "scheduled"]);

export const setCampaignRequestStatus = createServerFn({ method: "POST" })
  .inputValidator((data: { id: string; status: string; reviewer_email?: string; batch_id?: string; decline_reason?: string }) => {
    if (!REQUEST_STATUSES.has(data.status)) throw new Error(`Unknown request status "${data.status}".`);
    return data;
  })
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    // Approving or launching a request is a launch decision, and launching is admin-only.
    const { requireAdmin } = await import("./write-auth.server");
    const reviewerEmail = await requireAdmin();
    const client = await sb();
    const patch: Record<string, unknown> = { status: data.status, updated_at: new Date().toISOString(), reviewer_email: reviewerEmail };
    if (data.batch_id) patch["batch_id"] = data.batch_id;
    if (data.decline_reason) patch["decline_reason"] = data.decline_reason;
    const { error } = await client.from("campaign_requests").update(patch).eq("id", data.id).eq("status", "pending");
    if (error) throw new Error(error.message);
    return { ok: true };
  });
