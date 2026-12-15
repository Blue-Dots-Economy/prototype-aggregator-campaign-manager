import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { calendarDayInput, campaignRulesInput, editItemInput } from "./autopilot/settings";

const dayInput = z.object({ day: calendarDayInput.optional() }).strict();
const planInput = z.object({ planId: z.number().int().positive(), page: z.number().int().min(1).max(100_000).default(1) }).strict();
const phoneInput = z.object({ phone: z.string().min(1).max(30) }).strict();
const approvalPreviewInput = z.object({ planId: z.number().int().positive(), builtAt: z.string().min(1).max(80) }).strict();
const approvalInput = approvalPreviewInput.extend({ confirmation: z.string().max(100) }).strict();

const approvalSession = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const { requirePilot, requireLaunch } = await import("./write-auth.server");
  await requirePilot();
  const actor = await requireLaunch();
  return next({ context: { actor } });
});

async function day(value?: string): Promise<string> {
  return value ?? (await import("./autopilot/model")).istDay();
}

export const listPlansFn = createServerFn({ method: "GET" }).inputValidator((input) => dayInput.parse(input ?? {}))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAutopilotRead } = await import("./autopilot/access.server");
    await requireAutopilotRead();
    const { sbFor } = await import("./db.server");
    const { listAutopilotPlans } = await import("./autopilot/read.server");
    return listAutopilotPlans(sbFor(), await day(data.day));
  });

export const tonightFn = createServerFn({ method: "GET" }).inputValidator((input) => dayInput.parse(input ?? {}))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAutopilotRead } = await import("./autopilot/access.server");
    await requireAutopilotRead();
    const { sbFor } = await import("./db.server");
    const { loadTonight } = await import("./autopilot/read.server");
    return loadTonight(sbFor(), await day(data.day));
  });

export const getPlanFn = createServerFn({ method: "GET" }).inputValidator((input) => planInput.parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAutopilotRead } = await import("./autopilot/access.server");
    const actor = await requireAutopilotRead();
    const { sbFor } = await import("./db.server");
    const { getAutopilotPlan } = await import("./autopilot/read.server");
    return getAutopilotPlan(sbFor(), data.planId, data.page, actor.admin);
  });

export const getAutopilotSettingsFn = createServerFn({ method: "GET" })
  .handler(async () => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAutopilotRead } = await import("./autopilot/access.server");
    await requireAutopilotRead();
    const { sbFor } = await import("./db.server");
    const { loadAutopilotSettings } = await import("./autopilot/settings.server");
    return loadAutopilotSettings(sbFor());
  });

export const contactLookupFn = createServerFn({ method: "GET" }).inputValidator((input) => phoneInput.parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAutopilotRead } = await import("./autopilot/access.server");
    await requireAutopilotRead();
    const { sbFor } = await import("./db.server");
    const { lookupAutopilotContact } = await import("./autopilot/read.server");
    return lookupAutopilotContact(sbFor(), data.phone);
  });

export const buildNowFn = createServerFn({ method: "POST" })
  .handler(async () => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    const actor = await requireAdmin();
    const { sbFor } = await import("./db.server");
    const { istDay } = await import("./autopilot/model");
    const { buildAutopilotPlans } = await import("./autopilot/plan.server");
    const db = sbFor();
    const result = await buildAutopilotPlans(istDay(), { client: db });
    const { error } = await db.from("autopilot_audit").insert({ action: "build_now", actor, detail: {
      status: result.status, plans: result.plans.filter((plan) => !plan.skipped).length,
      people: result.plans.reduce((sum, plan) => sum + plan.people, 0),
      lines: result.plans.reduce((sum, plan) => sum + plan.lines, 0),
    } });
    if (error) throw new Error(error.message);
    return result;
  });

export const editItemFn = createServerFn({ method: "POST" }).inputValidator((input) => editItemInput.parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    const actor = await requireAdmin();
    const { sbFor } = await import("./db.server");
    const { editAutopilotItem } = await import("./autopilot/edit.server");
    return editAutopilotItem(sbFor(), data, actor);
  });

export const rejectPlanFn = createServerFn({ method: "POST" }).inputValidator((input) => z.object({ planId: z.number().int().positive() }).strict().parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    const actor = await requireAdmin();
    const { sbFor } = await import("./db.server");
    const { rejectAutopilotPlan } = await import("./autopilot/edit.server");
    return rejectAutopilotPlan(sbFor(), data.planId, actor);
  });

export const previewApprovalFn = createServerFn({ method: "POST" }).middleware([approvalSession])
  .inputValidator((input) => approvalPreviewInput.parse(input))
  .handler(async ({ data }) => {
    const { sbFor } = await import("./db.server");
    const { previewAutopilotApproval } = await import("./autopilot/approval.server");
    return previewAutopilotApproval(sbFor(), data);
  });

export const approvePlanFn = createServerFn({ method: "POST" }).middleware([approvalSession])
  .inputValidator((input) => approvalInput.parse(input))
  .handler(async ({ data, context }) => {
    const { sbFor } = await import("./db.server");
    const { approveAutopilotPlan } = await import("./autopilot/approval.server");
    return approveAutopilotPlan(sbFor(), data, context.actor);
  });

export const setAutopilotSettingsFn = createServerFn({ method: "POST" }).inputValidator((input) => campaignRulesInput.parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    const actor = await requireAdmin();
    const { sbFor } = await import("./db.server");
    const { saveAutopilotSettings } = await import("./autopilot/settings.server");
    return saveAutopilotSettings(sbFor(), data, actor);
  });

export const listDoNotCallFn = createServerFn({ method: "GET" })
  .handler(async () => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    await requireAdmin();
    const { sbFor } = await import("./db.server");
    const { listDoNotCall } = await import("./autopilot/settings.server");
    return listDoNotCall(sbFor());
  });

export const addDoNotCallFn = createServerFn({ method: "POST" }).inputValidator((input) => phoneInput.parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    const actor = await requireAdmin();
    const { sbFor } = await import("./db.server");
    const { addDoNotCall } = await import("./autopilot/settings.server");
    return addDoNotCall(sbFor(), data.phone, actor);
  });

export const removeDoNotCallFn = createServerFn({ method: "POST" }).inputValidator((input) => phoneInput.parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    const actor = await requireAdmin();
    const { sbFor } = await import("./db.server");
    const { removeDoNotCall } = await import("./autopilot/settings.server");
    return removeDoNotCall(sbFor(), data.phone, actor);
  });

export const legacyPlanCityFn = createServerFn({ method: "GET" }).inputValidator((input) => z.object({ planId: z.number().int().positive() }).strict().parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAutopilotRead } = await import("./autopilot/access.server");
    await requireAutopilotRead();
    const { sbFor } = await import("./db.server");
    const { autopilotPlanCity } = await import("./autopilot/read.server");
    return autopilotPlanCity(sbFor(), data.planId);
  });
