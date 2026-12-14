import type { SupabaseClient } from "@supabase/supabase-js";
import { phoneKey, statusOf, type AutopilotHistoryCall } from "./status";

interface CallRow {
  call_id: string;
  phone_key: string | null;
  phone: string | null;
  day: string;
  connected: boolean | null;
  drop_reason: string | null;
  callback_at: string | null;
  program: string | null;
  direction: string | null;
  is_test: boolean | null;
}

async function doNotCallKeys(db: SupabaseClient): Promise<Set<string>> {
  const keys = new Set<string>();
  for (let from = 0; from < 100_000; from += 1000) {
    const { data, error } = await db.from("autopilot_do_not_call").select("phone_key")
      .order("phone_key").range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) keys.add(row.phone_key);
    if ((data ?? []).length < 1000) break;
  }
  return keys;
}

export async function refreshAutopilotStatuses(today: string, client?: SupabaseClient): Promise<{ contacts: number; calls: number }> {
  const db = client ?? (await import("@/lib/db.server")).sbFor();
  const dnc = await doNotCallKeys(db);
  const histories = new Map<string, AutopilotHistoryCall[]>();
  let cursor = "";
  let calls = 0;
  for (let page = 0; page < 1000; page += 1) {
    let query = db.from("raya_calls").select("call_id,phone_key,phone,day,connected,drop_reason,callback_at,program,direction,is_test")
      .eq("is_test", false).or("direction.is.null,direction.neq.inbound").order("call_id").limit(1000);
    if (cursor) query = query.gt("call_id", cursor);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as CallRow[];
    for (const row of rows) {
      calls += 1;
      const key = phoneKey(row.phone_key ?? row.phone);
      if (!key || !row.day) continue;
      const list = histories.get(key) ?? [];
      list.push({
        day: row.day, connected: row.connected === true, dropReason: row.drop_reason,
        callbackAt: row.callback_at, program: row.program, direction: row.direction, isTest: row.is_test === true,
      });
      histories.set(key, list);
    }
    cursor = rows.at(-1)?.call_id ?? cursor;
    if (rows.length < 1000) break;
  }
  const keys = new Set([...histories.keys(), ...dnc]);
  const rows = [...keys].map((key) => {
    const status = statusOf(histories.get(key) ?? [], today, dnc.has(key));
    return {
      phone_key: key, status: status.status, reason: status.reason, next_due: status.nextDue,
      program: status.program, evenings: status.evenings, answered_evenings: status.answeredEvenings,
      last_day: status.lastDay, updated_at: new Date().toISOString(),
    };
  });
  for (let from = 0; from < rows.length; from += 500) {
    const { error } = await db.from("autopilot_contact_status").upsert(rows.slice(from, from + 500), { onConflict: "phone_key" });
    if (error) throw new Error(error.message);
  }
  return { contacts: rows.length, calls };
}
