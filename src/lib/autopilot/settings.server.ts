import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTOPILOT_DEFAULTS, defaultCampaignRules, type AutopilotAgent, type AutopilotCampaignRule } from "./model";
import { campaignRuleInput } from "./settings";
import { phoneKey } from "./status";
import type { AutopilotSettingsDto } from "./types";

export async function registeredAutopilotAgents(db: SupabaseClient): Promise<AutopilotAgent[]> {
  const { data, error } = await db.from("program_agents").select("agent_id,name,program")
    .in("program", ["kkb", "dkb"]).order("name").limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as AutopilotAgent[];
}

export function validateCampaignRules(input: unknown, agents: AutopilotAgent[]): AutopilotCampaignRule[] {
  const parsed = z.array(campaignRuleInput.strip()).max(20).parse(input);
  const byId = new Map(agents.map((agent) => [agent.agent_id, agent]));
  const seen = new Set<string>();
  return parsed.map((rule) => {
    const agent = byId.get(rule.agentId);
    if (!agent || agent.program !== rule.program) throw new Error("Choose a registered agent and its matching program.");
    const key = `${rule.city}:${rule.agentId}`;
    if (seen.has(key)) throw new Error("An agent can appear only once per city.");
    seen.add(key);
    return {
      ...rule,
      agentName: agent.name,
      audience: rule.program === "dkb" ? "employers" as const : "seekers" as const,
      weekdays: [...new Set(rule.weekdays)].sort(),
    };
  });
}

export async function loadAutopilotSettings(db: SupabaseClient): Promise<AutopilotSettingsDto> {
  const [agents, saved] = await Promise.all([
    registeredAutopilotAgents(db),
    db.from("autopilot_settings").select("value,updated_at,updated_by").eq("key", "autopilot_campaigns").maybeSingle(),
  ]);
  if (saved.error) throw new Error(saved.error.message);
  let campaigns = defaultCampaignRules(agents);
  if (saved.data) campaigns = validateCampaignRules(saved.data.value, agents);
  return {
    campaigns,
    agents: agents.map((agent) => ({ agentId: agent.agent_id, name: agent.name, program: agent.program })),
    defaults: AUTOPILOT_DEFAULTS,
    updatedAt: saved.data?.updated_at ?? null,
    updatedBy: saved.data?.updated_by ?? null,
  };
}

export async function saveAutopilotSettings(db: SupabaseClient, input: unknown, actor: string): Promise<{ rules: number }> {
  const agents = await registeredAutopilotAgents(db);
  const campaigns = validateCampaignRules(input, agents);
  const { error } = await db.from("autopilot_settings").upsert({
    key: "autopilot_campaigns", value: campaigns, updated_at: new Date().toISOString(), updated_by: actor,
  }, { onConflict: "key" });
  if (error) throw new Error(error.message);
  await db.from("autopilot_audit").insert({ action: "save_settings", actor, detail: { rules: campaigns.length } });
  return { rules: campaigns.length };
}

export async function listDoNotCall(db: SupabaseClient): Promise<Array<{ phoneKey: string; addedBy: string | null; addedAt: string }>> {
  const { data, error } = await db.from("autopilot_do_not_call").select("phone_key,added_by,added_at")
    .order("added_at", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({ phoneKey: row.phone_key, addedBy: row.added_by, addedAt: row.added_at }));
}

export async function addDoNotCall(db: SupabaseClient, phone: string, actor: string): Promise<{ phoneKey: string }> {
  const key = phoneKey(phone);
  if (!key) throw new Error("Enter a valid 10-digit Indian mobile number.");
  const { error } = await db.from("autopilot_do_not_call").upsert({ phone_key: key, added_by: actor }, { onConflict: "phone_key" });
  if (error) throw new Error(error.message);
  const { error: statusError } = await db.from("autopilot_contact_status").upsert({
    phone_key: key, status: "do_not_call", reason: "On the do-not-call list", next_due: null,
    program: null, evenings: 0, answered_evenings: 0, last_day: null, updated_at: new Date().toISOString(),
  }, { onConflict: "phone_key" });
  if (statusError) throw new Error(statusError.message);
  await db.from("autopilot_audit").insert({ action: "add_dnc", actor, detail: {} });
  return { phoneKey: key };
}

export async function removeDoNotCall(db: SupabaseClient, phone: string, actor: string): Promise<{ ok: true }> {
  const key = phoneKey(phone);
  if (!key) throw new Error("Invalid number");
  const { error } = await db.from("autopilot_do_not_call").delete().eq("phone_key", key);
  if (error) throw new Error(error.message);
  const { error: statusError } = await db.from("autopilot_contact_status").delete().eq("phone_key", key).eq("status", "do_not_call");
  if (statusError) throw new Error(statusError.message);
  await db.from("autopilot_audit").insert({ action: "remove_dnc", actor, detail: {} });
  return { ok: true };
}
