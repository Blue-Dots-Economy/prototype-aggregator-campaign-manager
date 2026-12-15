import type { SupabaseClient } from "@supabase/supabase-js";
import { saveLaunchedBatch } from "@/lib/launched-batches.server";
import { createRayaBatch, startRayaBatch, type RayaSchedule } from "@/lib/raya-launch.server";
import {
  allocateListLines, approvable, approvalConfirmation, approvalTiming,
  buildIsStale, confirmationError, contactExclusion, cutForTime, scheduledCityRefusal, startRefusal,
} from "./approval";
import { cityLabel, masterRegion, type AutopilotCity } from "./model";
import { localConcurrency, statusMap } from "./plan.server";
import { registeredAutopilotAgents } from "./settings.server";
import { phoneKey } from "./status";
import type { PlanContact } from "./types";

interface ApprovalPlanRow {
  id: number;
  city: AutopilotCity;
  day: string;
  status: string;
  built_at: string | null;
  completed_at: string | null;
}

interface ApprovalItemRow {
  id: number;
  position: number;
  agent_id: string;
  audience: string;
  people: number;
  concurrency: number;
  contacts: unknown;
  left_out: unknown;
  batch_id: string | null;
}

interface LoadedPlan {
  plan: ApprovalPlanRow;
  items: ApprovalItemRow[];
  agentNames: Map<string, string>;
}

export interface ApprovalPreviewListDto {
  itemId: number;
  agentName: string;
  people: number;
  lines: number;
  removed: number;
  trimmed: number;
  status: "ready" | "skipped" | "failed";
  reason: string | null;
}

export interface ApprovalPreviewDto {
  planId: number;
  removed: number;
  trimmed: number;
  startNow: boolean;
  startTime: string;
  lists: ApprovalPreviewListDto[];
}

export interface ApprovalFailureDto {
  itemId: number;
  list: string;
  reason: string;
  batchId: string | null;
}

export interface ApprovalResultDto {
  removed: number;
  trimmed: number;
  scheduled: number;
  startedNow: number;
  skipped: number;
  failed: ApprovalFailureDto[];
}

interface RecheckedItem {
  item: ApprovalItemRow;
  contacts: PlanContact[];
  lines: number;
  removed: number;
  trimmed: number;
  reason: string | null;
}

interface RecheckResult {
  items: RecheckedItem[];
  removed: number;
  trimmed: number;
  startNow: boolean;
  startTime: string;
  weekday: number;
}

function object(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : "Raya launch failed").slice(0, 500);
}

async function loadApprovalPlan(db: SupabaseClient, planId: number): Promise<LoadedPlan> {
  const [{ data: plan, error }, { data: items, error: itemsError }, agents] = await Promise.all([
    db.from("autopilot_plans").select("id,city,day,status,built_at,completed_at").eq("id", planId).maybeSingle(),
    db.from("autopilot_plan_items").select("id,position,agent_id,audience,people,concurrency,contacts,left_out,batch_id")
      .eq("plan_id", planId).order("position").limit(30),
    registeredAutopilotAgents(db),
  ]);
  if (error) throw new Error(error.message);
  if (itemsError) throw new Error(itemsError.message);
  if (!plan) throw new Error("Plan not found.");
  return {
    plan: plan as ApprovalPlanRow,
    items: ((items ?? []) as unknown as ApprovalItemRow[]).sort((a, b) => a.position - b.position),
    agentNames: new Map(agents.map((agent) => [agent.agent_id, agent.name])),
  };
}

function assertReview(loaded: LoadedPlan, shownBuiltAt: string, now: Date): void {
  const cityRefusal = scheduledCityRefusal(loaded.plan.city);
  if (cityRefusal) throw new Error(cityRefusal);
  const decision = approvable({
    status: loaded.plan.status,
    day: loaded.plan.day,
    builtAt: loaded.plan.built_at,
    completedAt: loaded.plan.completed_at,
  }, now);
  if (!decision.ok) throw new Error(decision.message);
  if (buildIsStale(shownBuiltAt, loaded.plan.built_at)) throw new Error("This plan was rebuilt; review it again.");
}

async function matchingPhoneKeys(db: SupabaseClient, table: string, column: string, keys: Set<string>): Promise<Set<string>> {
  const found = new Set<string>();
  const all = [...keys];
  for (let from = 0; from < all.length; from += 300) {
    const { data, error } = await db.from(table).select(column).in(column, all.slice(from, from + 300)).limit(1000);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const key = phoneKey((row as unknown as Record<string, unknown>)[column]);
      if (key) found.add(key);
    }
  }
  return found;
}

async function calledToday(db: SupabaseClient, keys: Set<string>, day: string): Promise<Set<string>> {
  const found = new Set<string>();
  const all = [...keys];
  for (let from = 0; from < all.length; from += 200) {
    let offset = 0;
    for (let page = 0; page < 100; page += 1) {
      const { data, error } = await db.from("raya_calls").select("phone_key")
        .in("phone_key", all.slice(from, from + 200)).eq("day", day).eq("is_test", false)
        .or("direction.is.null,direction.neq.inbound").order("call_id").range(offset, offset + 999);
      if (error) throw new Error(error.message);
      for (const row of data ?? []) {
        const key = phoneKey(row.phone_key);
        if (key) found.add(key);
      }
      offset += (data ?? []).length;
      if ((data ?? []).length < 1000) break;
    }
  }
  return found;
}

async function inActiveCampaign(db: SupabaseClient, batchIds: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (let from = 0; from < batchIds.length; from += 100) {
    let offset = 0;
    for (let page = 0; page < 100; page += 1) {
      const { data, error } = await db.from("launched_batch_inputs").select("normalized_phone")
        .in("batch_id", batchIds.slice(from, from + 100)).order("id").range(offset, offset + 999);
      if (error) throw new Error(error.message);
      for (const row of data ?? []) {
        const key = phoneKey(row.normalized_phone);
        if (key) found.add(key);
      }
      offset += (data ?? []).length;
      if ((data ?? []).length < 1000) break;
    }
  }
  return found;
}

/** Re-checks every contact without writing; approval calls this again after winning the claim. */
async function recheckPlan(db: SupabaseClient, loaded: LoadedPlan, now: Date): Promise<RecheckResult> {
  const timing = approvalTiming(loaded.plan.day, now);
  const capacity = await localConcurrency(db);
  if (capacity.warnings.length) {
    throw new Error("Concurrency usage could not be verified. Use Refresh concurrency before launching.");
  }
  const contactsByItem = loaded.items.map((item) => ({
    item,
    contacts: (Array.isArray(item.contacts) ? item.contacts : []) as Array<Record<string, unknown>>,
  }));
  const keys = new Set(contactsByItem.flatMap(({ contacts }) => contacts.map((contact) => phoneKey(contact["contact_phone"])).filter((key): key is string => Boolean(key))));
  const [statuses, dnc, called, active] = await Promise.all([
    statusMap(db, keys),
    matchingPhoneKeys(db, "autopilot_do_not_call", "phone_key", keys),
    calledToday(db, keys, loaded.plan.day),
    inActiveCampaign(db, capacity.batchIds),
  ]);

  const seen = new Set<string>();
  let free = capacity.free;
  let removed = 0;
  let trimmed = 0;
  const items: RecheckedItem[] = [];
  for (const { item, contacts } of contactsByItem) {
    const eligible: PlanContact[] = [];
    let itemRemoved = 0;
    for (const raw of contacts) {
      const key = phoneKey(raw["contact_phone"]);
      const duplicate = key ? seen.has(key) : false;
      if (key) seen.add(key);
      const status = key ? statuses.get(key) : undefined;
      const excluded = contactExclusion({
        key, duplicate, day: loaded.plan.day,
        ...(status ? { status: { status: status.status, nextDue: status.nextDue, lastDay: status.lastDay } } : {}),
        calledToday: key !== null && called.has(key),
        activeCampaign: key !== null && active.has(key),
        doNotCall: key !== null && dnc.has(key),
      });
      if (excluded) {
        itemRemoved += 1;
        continue;
      }
      eligible.push({
        contact_name: String(raw["contact_name"] ?? ""),
        contact_phone: String(raw["contact_phone"] ?? ""),
        country_code: String(raw["country_code"] ?? "91"),
        status: String(raw["status"] ?? "new") as PlanContact["status"],
      });
    }
    const cut = cutForTime(eligible, timing.share);
    const allocation = allocateListLines(item.concurrency, free);
    free = allocation.remaining;
    removed += itemRemoved;
    trimmed += cut.trimmed;
    items.push({
      item,
      contacts: cut.kept,
      lines: allocation.lines,
      removed: itemRemoved,
      trimmed: cut.trimmed,
      reason: cut.kept.length > 0 && allocation.lines === 0
        ? "Only 0 concurrency available — reduce concurrency or stop a running batch."
        : null,
    });
  }
  return { items, removed, trimmed, startNow: timing.startNow, startTime: timing.startTime, weekday: timing.weekday };
}

export async function previewAutopilotApproval(
  db: SupabaseClient,
  input: { planId: number; builtAt: string },
  now = new Date(),
): Promise<ApprovalPreviewDto> {
  const loaded = await loadApprovalPlan(db, input.planId);
  assertReview(loaded, input.builtAt, now);
  const checked = await recheckPlan(db, loaded, now);
  return {
    planId: input.planId,
    removed: checked.removed,
    trimmed: checked.trimmed,
    startNow: checked.startNow,
    startTime: checked.startTime,
    lists: checked.items.map(({ item, contacts, lines, removed, trimmed, reason }) => ({
      itemId: item.id,
      agentName: loaded.agentNames.get(item.agent_id) ?? item.agent_id,
      people: contacts.length,
      lines,
      removed,
      trimmed,
      status: contacts.length === 0 ? "skipped" : reason ? "failed" : "ready",
      reason: contacts.length === 0 ? "No people remain after the re-check." : reason,
    })),
  };
}

function launchMetadata(item: ApprovalItemRow, status: string, reason?: string): Record<string, any> {
  return {
    ...object(item.left_out),
    launch: { status, ...(reason ? { error: reason } : {}) },
  };
}

async function saveItemOutcome(
  db: SupabaseClient,
  item: ApprovalItemRow,
  outcome: { status: "scheduled" | "started" | "created" | "skipped" | "failed"; batchId?: string; contacts?: PlanContact[]; lines?: number; reason?: string },
): Promise<void> {
  const { error } = await db.from("autopilot_plan_items").update({
    batch_id: outcome.batchId === undefined ? item.batch_id : outcome.batchId,
    people: outcome.contacts?.length ?? item.people,
    concurrency: outcome.lines ?? item.concurrency,
    contacts: outcome.contacts ?? (Array.isArray(item.contacts) ? item.contacts : []),
    left_out: launchMetadata(item, outcome.status, outcome.reason),
  }).eq("id", item.id);
  if (error) throw new Error(error.message);
}

/** Uses the existing approval/batch fields; no schema or scheduler behaviour changes. */
export async function approveAutopilotPlan(
  db: SupabaseClient,
  input: { planId: number; builtAt: string; confirmation: string },
  actor: string,
  now = new Date(),
): Promise<ApprovalResultDto> {
  const before = await loadApprovalPlan(db, input.planId);
  assertReview(before, input.builtAt, now);
  const expected = approvalConfirmation(before.plan.city, before.plan.day);
  const confirmationProblem = confirmationError(expected, input.confirmation);
  if (confirmationProblem) throw new Error(confirmationProblem);

  const { data: claimed, error: claimError } = await db.from("autopilot_plans").update({
    status: "approved", approved_by: actor, approved_at: now.toISOString(), building_since: null,
  }).eq("id", input.planId).eq("status", "draft").eq("built_at", input.builtAt).select("id");
  if (claimError) throw new Error(claimError.message);
  if ((claimed ?? []).length !== 1) throw new Error("Someone else just approved or changed this plan.");

  const loaded = await loadApprovalPlan(db, input.planId);
  const checked = await recheckPlan(db, loaded, now);
  const failed: ApprovalFailureDto[] = [];
  let scheduled = 0;
  let startedNow = 0;
  let skipped = 0;

  for (const entry of checked.items) {
    const { item, contacts, lines } = entry;
    const agentName = loaded.agentNames.get(item.agent_id) ?? item.agent_id;
    if (contacts.length === 0) {
      await saveItemOutcome(db, item, { status: "skipped", contacts: [], lines: 0, reason: "No people remain after the re-check." });
      skipped += 1;
      continue;
    }
    if (entry.reason) {
      await saveItemOutcome(db, item, { status: "failed", reason: entry.reason });
      failed.push({ itemId: item.id, list: agentName, reason: entry.reason, batchId: null });
      continue;
    }

    let batchId: string | null = null;
    let startAccepted = false;
    try {
      const batchName = `Autopilot ${loaded.plan.day} ${cityLabel(loaded.plan.city)} ${item.position + 1} ${agentName}`;
      const created = await createRayaBatch({
        agentId: item.agent_id, agentName, batchName, contacts,
        region: loaded.plan.city, cityCampaign: masterRegion(loaded.plan.city),
      });
      if (!created.ok) {
        const validation = created.validation;
        throw new Error(`${String(validation.message)} (${String(validation.invalidRows ?? "?")} invalid of ${String(validation.totalRows ?? "?")})`);
      }
      batchId = created.batchId;
      await saveItemOutcome(db, item, { status: "created", batchId, reason: "Batch created; waiting to start." });
      await saveLaunchedBatch({
        batchId,
        program: item.audience === "employers" ? "dkb" : "kkb",
        agentId: item.agent_id,
        agentName,
        batchName,
        campaignDay: `Autopilot ${loaded.plan.day}`,
        campaignDate: loaded.plan.day,
        campaignType: "autopilot",
        cityCampaign: masterRegion(loaded.plan.city),
        region: loaded.plan.city,
        inputRows: contacts,
      });
      const schedule: RayaSchedule = {
        timezone: "Asia/Kolkata",
        start_time: checked.startTime,
        end_time: "21:00",
        days: [checked.weekday],
      };
      const started = await startRayaBatch({
        batchId, schedule, concurrency: lines, selectedStatuses: ["Pending"],
        agentId: item.agent_id, agentName, batchName,
        region: loaded.plan.city, cityCampaign: masterRegion(loaded.plan.city),
      });
      const refusal = startRefusal(started);
      if (refusal) throw new Error(refusal);
      startAccepted = true;
      const status = checked.startNow ? "started" : "scheduled";
      await saveItemOutcome(db, item, { status, batchId, contacts, lines });
      if (checked.startNow) startedNow += 1;
      else scheduled += 1;
    } catch (error) {
      const reason = batchId
        ? startAccepted
          ? `${errorMessage(error)} Batch ${batchId} started, but its final status could not be saved.`
          : `${errorMessage(error)} Batch ${batchId} was created but not started.`
        : errorMessage(error);
      try {
        await saveItemOutcome(db, item, { status: "failed", ...(batchId ? { batchId } : {}), reason });
      } catch {
        // Keep processing other lists; the returned failure still names this list.
      }
      failed.push({ itemId: item.id, list: agentName, reason, batchId });
    }
  }

  const { error: removedError } = await db.from("autopilot_plans").update({ removed_on_approve: checked.removed })
    .eq("id", input.planId).eq("status", "approved");
  if (removedError) throw new Error(removedError.message);
  const detail = {
    removed: checked.removed,
    trimmed: checked.trimmed,
    scheduled,
    startedNow,
    skipped,
    failed: failed.length,
  };
  const { error: auditError } = await db.from("autopilot_audit").insert({ action: "approve_plan", actor, detail });
  if (auditError) throw new Error(auditError.message);
  console.info("[autopilot] approval completed", detail);
  return { removed: checked.removed, trimmed: checked.trimmed, scheduled, startedNow, skipped, failed };
}
