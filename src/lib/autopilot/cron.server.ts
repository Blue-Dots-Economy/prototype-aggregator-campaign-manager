import { cronRequestRejection, type CronKeyLoader } from "@/lib/cron-secret.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildAutopilotPlans } from "./plan.server";
import { istDay, SCHEDULED_CITIES } from "./model";
import { loadTonight } from "./read.server";

export function autopilotSecretRejection(request: Request, load?: CronKeyLoader): Promise<Response | null> {
  return cronRequestRejection(request, "autopilot", load);
}

export async function runAutopilotCron(job: "build" | "refill" | "expire", force = false, client?: SupabaseClient): Promise<Record<string, unknown>> {
  const db = client ?? (await import("@/lib/db.server")).sbFor();
  if (job === "expire") {
    const { data, error } = await db.rpc("autopilot_expire");
    if (error) throw new Error(error.message);
    return { job, expired: Number(data ?? 0) };
  }
  const today = istDay();
  const current = await loadTonight(db, today);
  const scheduledPlans = current.plans.filter((plan) => (SCHEDULED_CITIES as readonly string[]).includes(plan.city));
  if (job === "build" && !force) {
    const complete = SCHEDULED_CITIES.every((city) => scheduledPlans.some((plan) => plan.city === city && plan.completedAt));
    if (complete) return { job, skipped: true, plans: 0, people: 0, lines: 0 };
  }
  if (job === "refill") {
    const empty = scheduledPlans.length === SCHEDULED_CITIES.length
      && scheduledPlans.every((plan) => plan.status === "draft" && plan.lines === 0);
    if (!empty) return { job, skipped: true, plans: 0, people: 0, lines: 0 };
  }
  const result = await buildAutopilotPlans(today, { client: db });
  return {
    job, skipped: false, status: result.status,
    plans: result.plans.filter((plan) => !plan.skipped).length,
    people: result.plans.reduce((sum, plan) => sum + plan.people, 0),
    lines: result.plans.reduce((sum, plan) => sum + plan.lines, 0),
  };
}
