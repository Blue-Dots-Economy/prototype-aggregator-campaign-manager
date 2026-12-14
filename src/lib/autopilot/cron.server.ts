import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildAutopilotPlans } from "./plan.server";
import { istDay } from "./model";
import { loadTonight } from "./read.server";

export function autopilotSecretRejection(request: Request): Response | null {
  const secret = process.env["AUTOPILOT_SECRET"];
  if (!secret) return Response.json({ ok: false, error: "Autopilot is not configured" }, { status: 503 });
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  return null;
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
  if (job === "build" && !force) {
    const complete = ["gzb", "hubli"].every((city) => current.plans.some((plan) => plan.city === city && plan.completedAt));
    if (complete) return { job, skipped: true, plans: 0, people: 0, lines: 0 };
  }
  if (job === "refill") {
    const empty = current.plans.length === 2 && current.plans.every((plan) => plan.status === "draft" && plan.lines === 0);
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
