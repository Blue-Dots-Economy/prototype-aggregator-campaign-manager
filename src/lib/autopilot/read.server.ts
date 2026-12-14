import type { SupabaseClient } from "@supabase/supabase-js";
import type { AutopilotCity } from "./model";
import { registeredAutopilotAgents } from "./settings.server";
import { phoneKey, type AutopilotStatus } from "./status";
import type { ContactLookupDto, PlanContact, PlanDetailDto, PlanItemDto, PlanSummaryDto, TonightDto } from "./types";

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String).filter((item) => item.length < 300).slice(0, 30) : [];
}

function counts(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([key, n]) => {
    const parsed = Number(n);
    return Number.isFinite(parsed) ? [[key, parsed]] : [];
  }));
}

function summary(row: Record<string, unknown>): PlanSummaryDto {
  return {
    id: Number(row["id"]), city: String(row["city"]) as AutopilotCity, day: String(row["day"]),
    status: String(row["status"]), lines: Number(row["lines"] ?? 0), warnings: strings(row["warnings"]),
    builtAt: row["built_at"] ? String(row["built_at"]) : null,
    completedAt: row["completed_at"] ? String(row["completed_at"]) : null,
    lists: Number(row["lists"] ?? 0), people: Number(row["people"] ?? 0),
  };
}

export async function loadTonight(db: SupabaseClient, day: string): Promise<TonightDto> {
  const { data, error } = await db.rpc("autopilot_tonight", { p_day: day });
  if (error) throw new Error(error.message);
  const value = (data ?? {}) as Record<string, unknown>;
  const manual = Array.isArray(value["manualBatches"]) ? value["manualBatches"] as Array<Record<string, unknown>> : [];
  const last = (value["lastNight"] ?? {}) as Record<string, unknown>;
  return {
    day,
    plans: (Array.isArray(value["plans"]) ? value["plans"] as Array<Record<string, unknown>> : []).map(summary),
    manualBatches: manual.map((row) => ({
      batchId: String(row["batchId"] ?? ""), name: row["name"] ? String(row["name"]) : null,
      agent: row["agent"] ? String(row["agent"]) : null, program: String(row["program"] ?? ""),
    })),
    lastNight: { calls: Number(last["calls"] ?? 0), connected: Number(last["connected"] ?? 0), people: Number(last["people"] ?? 0) },
  };
}

export async function listAutopilotPlans(db: SupabaseClient, day: string): Promise<PlanSummaryDto[]> {
  return (await loadTonight(db, day)).plans;
}

export async function getAutopilotPlan(db: SupabaseClient, planId: number, requestedPage: number, admin: boolean): Promise<PlanDetailDto | null> {
  const page = Math.max(1, Math.min(100_000, Math.floor(requestedPage)));
  const [{ data: plan, error }, { data: items, error: itemsError }, agents] = await Promise.all([
    db.from("autopilot_plans").select("id,city,day,status,lines,warnings,built_at,completed_at").eq("id", planId).maybeSingle(),
    db.from("autopilot_plan_items").select("id,position,agent_id,audience,people,concurrency,why,left_out,contacts,batch_id")
      .eq("plan_id", planId).order("position").limit(30),
    registeredAutopilotAgents(db),
  ]);
  if (error) throw new Error(error.message);
  if (itemsError) throw new Error(itemsError.message);
  if (!plan) return null;
  const names = new Map(agents.map((agent) => [agent.agent_id, agent.name]));
  const mapped: PlanItemDto[] = (items ?? []).map((item) => {
    const all = (Array.isArray(item.contacts) ? item.contacts : []) as Array<Record<string, unknown>>;
    const contacts: PlanContact[] = all.slice((page - 1) * 50, page * 50).map((contact) => {
      const phone = String(contact["contact_phone"] ?? "");
      return {
        contact_name: String(contact["contact_name"] ?? ""),
        contact_phone: admin ? phone : phone ? `••••••${phone.replace(/\D/g, "").slice(-4)}` : "",
        country_code: String(contact["country_code"] ?? "91"),
        status: String(contact["status"] ?? "new") as AutopilotStatus,
      };
    });
    return {
      id: Number(item.id), position: Number(item.position), agentId: item.agent_id,
      agentName: names.get(item.agent_id) ?? item.agent_id, audience: item.audience,
      people: Number(item.people), concurrency: Number(item.concurrency), why: counts(item.why),
      leftOut: counts(item.left_out), contacts, hasMore: all.length > page * 50,
      batchId: item.batch_id ?? null,
    };
  });
  return {
    id: Number(plan.id), city: plan.city as AutopilotCity, day: plan.day, status: plan.status,
    lines: plan.lines, warnings: strings(plan.warnings), builtAt: plan.built_at, completedAt: plan.completed_at,
    items: mapped, page,
  };
}

export async function lookupAutopilotContact(db: SupabaseClient, phone: string): Promise<ContactLookupDto | null> {
  const key = phoneKey(phone);
  if (!key) throw new Error("Enter a valid 10-digit Indian mobile number.");
  const { data, error } = await db.from("autopilot_contact_status")
    .select("status,reason,next_due,program,evenings,answered_evenings,last_day,updated_at")
    .eq("phone_key", key).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    status: data.status, reason: data.reason, nextDue: data.next_due, program: data.program,
    evenings: data.evenings, answeredEvenings: data.answered_evenings, lastDay: data.last_day, updatedAt: data.updated_at,
  };
}

export async function autopilotPlanCity(db: SupabaseClient, planId: number): Promise<AutopilotCity | null> {
  const { data, error } = await db.from("autopilot_plans").select("city").eq("id", planId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.city as AutopilotCity | undefined) ?? null;
}
