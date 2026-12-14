import type { SupabaseClient } from "@supabase/supabase-js";
import { capLines } from "./plan";
import { phoneKey } from "./status";
import type { editItemInput } from "./settings";
import type { z } from "zod";

export async function editAutopilotItem(db: SupabaseClient, change: z.infer<typeof editItemInput>, actor: string): Promise<{ planId: number }> {
  const { data: item, error } = await db.from("autopilot_plan_items")
    .select("id,plan_id,people,concurrency,left_out,contacts,autopilot_plans!inner(status)").eq("id", change.itemId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!item || (item.autopilot_plans as unknown as { status?: string })?.status !== "draft") throw new Error("Draft list not found.");
  let contacts = (Array.isArray(item.contacts) ? item.contacts : []) as Array<Record<string, unknown>>;
  if (change.dropPhone) {
    const key = phoneKey(change.dropPhone);
    if (!key) throw new Error("Invalid number");
    contacts = contacts.filter((contact) => phoneKey(contact["contact_phone"]) !== key);
  }
  if (change.people !== undefined) {
    if (change.people > Number(item.people)) throw new Error("People can only be lowered.");
    contacts = contacts.slice(0, change.people);
  }
  const share = Number((item.left_out as Record<string, unknown> | null)?.["share"] ?? item.concurrency);
  if (change.lines !== undefined && (change.lines > Number(item.concurrency) || change.lines > share)) {
    throw new Error("Lines can only be lowered, up to this list's original share.");
  }
  const people = contacts.length;
  const concurrency = change.remove ? 0 : capLines(change.lines ?? Number(item.concurrency), people);
  const payload = {
    people, concurrency, contacts,
    ...(change.remove ? { remove: true } : {}),
  };
  const { data: planId, error: editError } = await db.rpc("autopilot_edit_item", {
    p_item: change.itemId, p_change: payload, p_actor: actor,
  });
  if (editError) throw new Error(editError.message);
  if (planId === null) throw new Error("Draft list not found.");
  return { planId: Number(planId) };
}

export async function rejectAutopilotPlan(db: SupabaseClient, planId: number, actor: string): Promise<{ ok: true }> {
  const { data, error } = await db.rpc("autopilot_reject_plan", { p_plan: planId, p_actor: actor });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Only a draft plan can be rejected.");
  return { ok: true };
}
