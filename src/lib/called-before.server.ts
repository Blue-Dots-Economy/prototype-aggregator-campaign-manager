// Read-only lookup: which phones were in a batch launched from the wizard in the last N days.
import { createClient } from "@supabase/supabase-js";

export interface CalledBefore { phone: string; batchId: string; at: string }

/** The last 10 digits, the form launched_batch_inputs stores. */
const tenDigits = (v: unknown) => String(v ?? "").replace(/\D+/g, "").slice(-10);

/** The contacts without anyone who was in a batch of the last 7 days. Runs right before a batch is created, so an earlier check in the page cannot be stale. */
export async function leaveOutRecentlyCalled<T extends Record<string, unknown>>(contacts: T[]): Promise<{ contacts: T[]; leftOut: string[] }> {
  let recent: Set<string>;
  try {
    recent = new Set((await findCalledBefore(contacts.map((c) => tenDigits(c.contact_phone)))).map((c) => c.phone));
  } catch (e) {
    throw new Error(`Could not check who was called in the last 7 days (${e instanceof Error ? e.message : "unknown error"}). Try again, or untick "Leave them out" on Review.`);
  }
  const kept = contacts.filter((c) => !recent.has(tenDigits(c.contact_phone)));
  if (!kept.length) throw new Error("Everyone in this audience was in a campaign created in the last 7 days. Nobody was called.");
  return { contacts: kept, leftOut: [...recent] };
}

const PAGE = 1000;
const CHUNK = 500;
const ID_CHUNK = 200; // keeps the .in() URL short however many recent batches there are

export async function findCalledBefore(phones: string[], days = 7, now = new Date()): Promise<CalledBefore[]> {
  if (!phones.length || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return [];
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const when = new Map<string, string>();
  // PostgREST caps a read at 1,000 rows: page with a stable order until an empty page.
  for (let from = 0; ; ) {
    const { data: batches, error } = await c
      .from("launched_batches")
      .select("batch_id,created_at")
      .gte("created_at", since)
      .order("created_at")
      .order("batch_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const b of batches ?? []) when.set(String(b.batch_id), String(b.created_at));
    if (!batches || batches.length === 0) break;
    from += batches.length;
  }
  if (!when.size) return [];
  const ids = [...when.keys()];
  const latest = new Map<string, CalledBefore>();
  for (let j = 0; j < ids.length; j += ID_CHUNK) {
    const idChunk = ids.slice(j, j + ID_CHUNK);
    for (let i = 0; i < phones.length; i += CHUNK) {
      const chunk = phones.slice(i, i + CHUNK);
      // Stable order, step by rows actually returned, stop only on an empty page (AGENTS.md).
      for (let from = 0; ; ) {
        const { data: rows, error: e } = await c
          .from("launched_batch_inputs")
          .select("normalized_phone,batch_id")
          .in("batch_id", idChunk)
          .in("normalized_phone", chunk)
          .order("batch_id")
          .order("normalized_phone")
          .range(from, from + PAGE - 1);
        if (e) throw new Error(e.message);
        for (const r of rows ?? []) {
          const phone = String(r.normalized_phone);
          const batchId = String(r.batch_id);
          const at = when.get(batchId) ?? "";
          const prev = latest.get(phone);
          if (!prev || at > prev.at) latest.set(phone, { phone, batchId, at });
        }
        if (!rows || rows.length === 0) break;
        from += rows.length;
      }
    }
  }
  return [...latest.values()];
}
