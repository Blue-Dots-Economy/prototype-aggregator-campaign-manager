import type { SupabaseClient } from "@supabase/supabase-js";
import { ACTIVE_BATCH_STATUSES, pickBatchConcurrency } from "@/lib/concurrency.model";
import { masterClient } from "@/lib/master-cohort.server";
import { cycleStart, heldOut } from "./holdout";
import {
  SCHEDULED_CITIES, AUTOPILOT_DEFAULTS, isScheduledCity, masterRegion, weekdayIst,
  type AutopilotCity, type AutopilotCampaignRule,
} from "./model";
import { assertBuildWindow, capLines, peopleFor, split, STATUS_ORDER } from "./plan";
import { loadAutopilotSettings } from "./settings.server";
import { addDays, isCallable, phoneKey, statusOf, type AutopilotContactStatus } from "./status";
import { refreshAutopilotStatuses } from "./status-refresh.server";
import type { PlanContact } from "./types";

interface Candidate {
  key: string;
  contact: PlanContact;
  lastDay: string | null;
}

interface RawCandidate {
  key: string;
  name: string;
  phone: string;
  countryCode: string;
}

interface RawPool {
  rule: AutopilotCampaignRule;
  raw: RawCandidate[];
  left: Record<string, number>;
  error?: string;
}

interface Pool extends RawPool {
  eligible: Candidate[];
  held: Candidate[];
}

export interface AutopilotBuildResult {
  day: string;
  status: "ok" | "partial";
  plans: Array<{ city: AutopilotCity; planId: number | null; lines: number; people: number; lists: number; skipped: boolean }>;
  warnings: string[];
}

export interface AutopilotBuildOptions {
  client?: SupabaseClient;
  master?: SupabaseClient | null;
  now?: () => Date;
  refresh?: boolean;
}

function bump(counts: Record<string, number>, key: string, amount = 1): void {
  counts[key] = (counts[key] ?? 0) + amount;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export async function localConcurrency(db: SupabaseClient): Promise<{ free: number; warnings: string[]; batchIds: string[] }> {
  const { data, error } = await db.from("raya_batches").select("batch_id,status,raw,synced_at")
    .order("synced_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  let used = 0;
  let unknown = 0;
  const batchIds: string[] = [];
  for (const batch of data ?? []) {
    if (!ACTIVE_BATCH_STATUSES.has(String(batch.status ?? "").toLowerCase().trim())) continue;
    batchIds.push(String(batch.batch_id));
    const concurrency = pickBatchConcurrency(record(batch.raw));
    if (concurrency) used += concurrency;
    else unknown += 1;
  }
  return {
    free: Math.max(0, AUTOPILOT_DEFAULTS.cap - used),
    warnings: unknown ? [`${unknown} active synced batch(es) have no saved concurrency; their usage is counted as zero for this draft.`] : [],
    batchIds,
  };
}

async function averageCallMinutes(db: SupabaseClient): Promise<number> {
  const { data, error } = await db.from("raya_calls").select("duration_s")
    .eq("connected", true).gt("duration_s", 0).order("synced_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const durations = (data ?? []).map((row) => Number(row.duration_s)).filter((n) => Number.isFinite(n) && n > 0);
  if (!durations.length) return AUTOPILOT_DEFAULTS.avgMin;
  return Math.max(0.5, durations.reduce((sum, n) => sum + n, 0) / durations.length / 60);
}

async function recentApprovedKeys(db: SupabaseClient, today: string): Promise<Set<string>> {
  const { data: plans, error } = await db.from("autopilot_plans").select("id")
    .eq("status", "approved").gte("day", addDays(today, -7)).limit(100);
  if (error) throw new Error(error.message);
  const ids = (plans ?? []).map((plan) => plan.id);
  if (!ids.length) return new Set();
  const { data, error: itemsError } = await db.from("autopilot_plan_items").select("contacts")
    .in("plan_id", ids).limit(200);
  if (itemsError) throw new Error(itemsError.message);
  const keys = new Set<string>();
  for (const item of data ?? []) {
    for (const contact of Array.isArray(item.contacts) ? item.contacts : []) {
      const key = phoneKey(record(contact)["contact_phone"]);
      if (key) keys.add(key);
    }
  }
  return keys;
}

export async function statusMap(db: SupabaseClient, keys: Set<string>): Promise<Map<string, AutopilotContactStatus>> {
  const result = new Map<string, AutopilotContactStatus>();
  const all = [...keys];
  for (let from = 0; from < all.length; from += 400) {
    const { data, error } = await db.from("autopilot_contact_status")
      .select("phone_key,status,reason,next_due,program,evenings,answered_evenings,last_day")
      .in("phone_key", all.slice(from, from + 400));
    if (error) throw new Error(error.message);
    for (const row of data ?? []) result.set(row.phone_key, {
      status: row.status as AutopilotContactStatus["status"], reason: row.reason, nextDue: row.next_due,
      program: row.program, evenings: row.evenings, answeredEvenings: row.answered_evenings, lastDay: row.last_day,
    });
  }
  return result;
}

async function claimCity(db: SupabaseClient, city: AutopilotCity, day: string): Promise<{ id: number; claim: string } | null> {
  const { data, error } = await db.rpc("autopilot_claim_plan", { p_city: city, p_day: day });
  if (error) throw new Error(error.message);
  const row = data?.[0];
  return row ? { id: Number(row.id), claim: row.building_since } : null;
}

function sortedCandidates(candidates: Candidate[]): Candidate[] {
  return [...candidates].sort((a, b) => (STATUS_ORDER[a.contact.status] ?? 9) - (STATUS_ORDER[b.contact.status] ?? 9)
    || String(a.lastDay ?? "").localeCompare(String(b.lastDay ?? "")) || a.key.localeCompare(b.key));
}

/** Builds local drafts only. This module deliberately has no Raya API dependency. */
export async function buildAutopilotPlans(today: string, options: AutopilotBuildOptions = {}): Promise<AutopilotBuildResult> {
  const now = options.now ?? (() => new Date());
  assertBuildWindow(today, now());
  const db = options.client ?? (await import("@/lib/db.server")).sbFor();
  if (options.refresh !== false) await refreshAutopilotStatuses(today, db);
  const master = options.master === undefined ? masterClient() : options.master;
  const settings = await loadAutopilotSettings(db);
  const warnings: string[] = [];
  const { free, warnings: capacityWarnings } = await localConcurrency(db);
  warnings.push(...capacityWarnings);
  const avgMin = await averageCallMinutes(db);
  const rules = settings.campaigns.filter((rule) => isScheduledCity(rule.city) && rule.weekdays.includes(weekdayIst(today)));

  const claims = new Map<AutopilotCity, { id: number; claim: string }>();
  const plans: AutopilotBuildResult["plans"] = [];
  for (const city of SCHEDULED_CITIES) {
    const claim = await claimCity(db, city, today);
    if (claim) claims.set(city, claim);
    else {
      plans.push({ city, planId: null, lines: 0, people: 0, lists: 0, skipped: true });
      warnings.push(`${city}: no draft was available to build.`);
    }
  }

  try {
    const sourceLimit = Math.max(1, Math.ceil(peopleFor(free, avgMin) * 1.25));
    const rawPools: RawPool[] = [];
    for (const rule of rules.filter((item) => claims.has(item.city))) {
      const left: Record<string, number> = {};
      if (!master) {
        rawPools.push({ rule, raw: [], left, error: "Audience source is not configured." });
        continue;
      }
      if (free <= 0) {
        rawPools.push({ rule, raw: [], left });
        continue;
      }
      const { data, error } = await master.rpc("pick_resolve", {
        _program: rule.program, _confidence_min: null, _max_campaigns: null,
        _cooldown_days: AUTOPILOT_DEFAULTS.cooldown, _region: masterRegion(rule.region), _lim: sourceLimit,
      });
      if (error) {
        rawPools.push({ rule, raw: [], left, error: error.message.slice(0, 200) });
        continue;
      }
      const contacts = Array.isArray(record(data)["contacts"]) ? record(data)["contacts"] as unknown[] : [];
      const raw: RawCandidate[] = [];
      for (const value of contacts.slice(0, sourceLimit)) {
        const contact = record(value);
        const key = phoneKey(contact["contact_phone"]);
        if (!key) { bump(left, "Invalid number"); continue; }
        raw.push({
          key, name: String(contact["contact_name"] ?? ""), phone: String(contact["contact_phone"] ?? ""),
          countryCode: String(contact["country_code"] ?? "91"),
        });
      }
      rawPools.push({ rule, raw, left });
    }

    const recent = await recentApprovedKeys(db, today);
    const allKeys = new Set(rawPools.flatMap((pool) => pool.raw.map((candidate) => candidate.key)));
    const statuses = await statusMap(db, allKeys);
    const cycle = cycleStart(today);
    const pools: Pool[] = rawPools.map((pool) => {
      const eligible: Candidate[] = [];
      const held: Candidate[] = [];
      const seen = new Set<string>();
      for (const raw of pool.raw) {
        if (seen.has(raw.key)) continue;
        seen.add(raw.key);
        const status = statuses.get(raw.key) ?? statusOf([], today);
        const candidate: Candidate = {
          key: raw.key, lastDay: status.lastDay,
          contact: { contact_name: raw.name, contact_phone: raw.phone, country_code: raw.countryCode, status: status.status },
        };
        if (!isCallable(status.status)) { bump(pool.left, status.status === "do_not_call" ? "Do not call" : "Not callable"); continue; }
        if (recent.has(raw.key)) { bump(pool.left, "On a recent Autopilot list"); continue; }
        if (pool.rule.program !== "dkb" && heldOut(raw.key, cycle)) {
          held.push(candidate);
          bump(pool.left, "Held out (sample)");
          continue;
        }
        eligible.push(candidate);
      }
      return { ...pool, eligible, held };
    });

    for (const pool of pools) if (pool.error) warnings.push(`${pool.rule.agentName}: ${pool.error}`);
    if (!rules.length) warnings.push("No campaign rules are enabled for this weekday.");
    if (free <= 0) warnings.push("No concurrency lines are free in the synced local batches.");

    const cityLines = split(SCHEDULED_CITIES.filter((city) => claims.has(city)).map((city) => ({
      key: city, people: pools.filter((pool) => pool.rule.city === city).reduce((sum, pool) => sum + pool.eligible.length, 0),
    })), free);

    const tonight = new Set<string>();
    for (const city of SCHEDULED_CITIES) {
      const claim = claims.get(city);
      if (!claim) continue;
      const cityPools = pools.filter((pool) => pool.rule.city === city);
      const shares = split(cityPools.map((pool) => ({ key: `${pool.rule.agentId}:${pool.rule.program}`, people: pool.eligible.length })), cityLines[city] ?? 0);
      const items: Array<Record<string, unknown>> = [];
      const holdoutRows: Array<{ phone_key: string; cycle_start: string }> = [];
      let position = 0;
      for (const pool of cityPools) {
        const share = shares[`${pool.rule.agentId}:${pool.rule.program}`] ?? 0;
        const concurrency = capLines(share, pool.eligible.length);
        const target = Math.min(pool.eligible.length, peopleFor(concurrency, avgMin));
        const ordered = sortedCandidates(pool.eligible);
        const selected: Candidate[] = [];
        let another = 0;
        for (const candidate of ordered) {
          if (selected.length >= target) break;
          if (tonight.has(candidate.key)) { another += 1; continue; }
          tonight.add(candidate.key);
          selected.push(candidate);
        }
        bump(pool.left, "On another list tonight", another);
        bump(pool.left, "Not reached tonight", Math.max(0, pool.eligible.length - selected.length - another));
        const why: Record<string, number> = {};
        for (const candidate of selected) bump(why, candidate.contact.status);
        for (const candidate of sortedCandidates(pool.held).slice(0, Math.ceil(selected.length / 9))) {
          holdoutRows.push({ phone_key: candidate.key, cycle_start: cycle });
        }
        items.push({
          position, agent_id: pool.rule.agentId, audience: pool.rule.audience,
          people: selected.length, concurrency, why,
          left_out: { ...pool.left, share }, contacts: selected.map((candidate) => candidate.contact),
        });
        position += 1;
      }
      const { error } = await db.rpc("autopilot_replace_items", {
        p_plan: claim.id, p_items: items, p_holdout: holdoutRows,
      });
      if (error) throw new Error(error.message);
      const lines = items.reduce((sum, item) => sum + Number(item["concurrency"] ?? 0), 0);
      const people = items.reduce((sum, item) => sum + Number(item["people"] ?? 0), 0);
      const cityWarnings = [...warnings, ...items.length === 0 ? ["No eligible campaign rules produced lists."] : []];
      const { data: finished, error: finishError } = await db.rpc("autopilot_finish_plan", {
        p_id: claim.id, p_claim: claim.claim, p_lines: lines, p_warnings: cityWarnings,
      });
      if (finishError) throw new Error(finishError.message);
      if (!finished) throw new Error("The plan claim changed before completion.");
      plans.push({ city, planId: claim.id, lines, people, lists: items.filter((item) => Number(item["people"]) > 0).length, skipped: false });
    }
  } catch (error) {
    warnings.push(error instanceof Error ? error.message.slice(0, 300) : "Build interrupted");
    for (const claim of claims.values()) {
      if (plans.some((plan) => plan.planId === claim.id)) continue;
      await db.rpc("autopilot_release_plan", { p_id: claim.id, p_claim: claim.claim });
    }
  }

  return { day: today, status: warnings.length ? "partial" : "ok", plans, warnings: [...new Set(warnings)].slice(0, 30) };
}
