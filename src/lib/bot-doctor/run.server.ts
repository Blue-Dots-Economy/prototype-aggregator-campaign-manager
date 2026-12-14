import { matchesCronSecret } from "@/lib/cron-secret.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sbFor } from "@/lib/db.server";
import { scanCallIssues, pruneIssueRows } from "./scan.server";
import { issuesPage, periodIssues, todayShifts } from "./issues.server";
import { doctorPage } from "./doctor.server";
import { OUTCOME_TEXT, type Outcome } from "./outcome";
import { FUNNEL, describe, shiftDay } from "./issues";

export function botDoctorSecretRejection(request: Request): Response | null {
  const secret = process.env.BOT_DOCTOR_SECRET;
  if (!secret) return Response.json({ ok: false, error: "Bot Doctor scheduler is not configured" }, { status: 503 });
  if (!matchesCronSecret(request.headers.get("x-cron-secret"), secret)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export const todayIst = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

async function notify(text: string): Promise<void> {
  const url = process.env.ALERT_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
  } catch { /* Alerts never fail the scan. */ }
}

export async function alertSpikes(client: SupabaseClient, today: string): Promise<number> {
  const { data, error } = await client.from("bot_doctor_state").select("value").eq("key", "doctor_alerts").maybeSingle();
  if (error) throw new Error(error.message);
  const expected = data?.value ?? null;
  const previous = expected && expected.day === today && Array.isArray(expected.keys) ? expected.keys.map(String) : [];
  const sent = new Set(previous);
  const shifts = (await todayShifts(client, today)).filter((s) => !sent.has(`shift|${s.agent}|${s.metric}`));
  if (!shifts.length) return 0;
  const keys = [...previous, ...shifts.map((s) => `shift|${s.agent}|${s.metric}`)];
  const { data: claimed, error: claimError } = await client.rpc("bot_doctor_claim_alerts", {
    p_day: today, p_keys: keys, p_expected: expected,
  });
  if (claimError) throw new Error(claimError.message);
  if (!claimed) return 0;
  for (const { agent, metric, shift } of shifts) {
    const label = FUNNEL[metric] ?? describe(metric, null).title;
    await notify(`Bot doctor: ${agent}: ${label} changed today: ${(shift.before * 100).toFixed(0)}% → ${(shift.now * 100).toFixed(0)}% (${shift.of} calls, against the 30 days before).`);
  }
  return shifts.length;
}

export async function morningSummary(client: SupabaseClient, today: string): Promise<boolean> {
  const { data, error } = await client.from("bot_doctor_state").insert({ key: `morning:${today}` }).select("key");
  if (error) {
    if (error.code === "23505") return false;
    throw new Error(error.message);
  }
  if (!data?.length) return false;
  try {
  const yesterday = shiftDay(today, -1);
  const { data: summary, error: summaryError } = await client.rpc("bot_doctor_morning", { p_day: yesterday });
  if (summaryError) throw new Error(summaryError.message);
  let text = `Morning summary for ${yesterday}: ${summary.calls} calls, ${summary.reached} people reached, ${summary.engaged} interested, ${summary.applied} applications.`;
  if (summary.biggest) {
    const b = summary.biggest;
    text += ` Biggest problem: ${b.agent}, "${OUTCOME_TEXT[b.outcome as Outcome] ?? b.outcome}" on ${b.n} calls.`;
  }
  try {
    const high = (await periodIssues(client, yesterday, 1)).filter((i) => i.isNew && i.priority === "High").length;
    text += ` New High issues: ${high}.`;
  } catch { text += " New High issues: issues unavailable."; }
  await notify(text);
  return true;
  } catch (error) {
    const { error: releaseError } = await client.from("bot_doctor_state").delete().eq("key", `morning:${today}`);
    if (releaseError) throw new Error(`${String(error)}; claim release failed: ${releaseError.message}`);
    throw error;
  }
}

export async function performBotDoctorRun(client = sbFor(), now = Date.now()) {
  const today = todayIst();
  const deadline = now + 50_000;
  const scan = await scanCallIssues({ client, limit: 400, deadline: Math.min(deadline, now + 40_000), today });
  let pruned = false; let alerts = 0; let morning = false; let warmed = false;
  if (Date.now() < deadline) pruned = await pruneIssueRows(client, today);
  if (deadline - Date.now() >= 8_000) alerts = await alertSpikes(client, today);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(new Date()));
  if (hour >= 6 && Date.now() < deadline) morning = await morningSummary(client, today);
  if (deadline - Date.now() >= 15_000) {
    await Promise.all([issuesPage(client, today, 7), doctorPage(client, today, 7)]);
    warmed = true;
  }
  return { scanned: scan.scanned, findings: scan.findings, pruned, alerts, morning, warmed };
}
