import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const days = z.union([z.literal(1), z.literal(7), z.literal(30)]).default(7);
const batchId = z.string().regex(/^[\w-]{1,64}$/);
const istDay = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const calendarDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Invalid calendar date");
const statusInput = z.object({
  signature: z.string().regex(/^[\w:>.|-]{1,200}$/),
  agent: z.string().min(1).max(80),
  status: z.enum(["new", "raised", "fix_shipped", "expected"]),
  fixedOn: calendarDay.nullish(),
  ref: z.string().regex(/^[\w.-]{0,20}$/).nullish(),
  note: z.string().transform((s) => s.slice(0, 300)).nullish(),
}).strict().superRefine((value, ctx) => {
  if (value.status === "fix_shipped") {
    if (!value.fixedOn) ctx.addIssue({ code: "custom", message: "Fix day is required" });
    else if (value.fixedOn > istDay()) ctx.addIssue({ code: "custom", message: "Fix day cannot be in the future" });
  }
});

export const doctorFn = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ days }).strict().parse(input ?? {}))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireBotDoctorRead } = await import("./bot-doctor/access.server");
    await requireBotDoctorRead();
    const [{ sbFor }, { doctorPage }, { todayIst }] = await Promise.all([
      import("./db.server"), import("./bot-doctor/doctor.server"), import("./bot-doctor/run.server"),
    ]);
    return doctorPage(sbFor(), todayIst(), data.days);
  });

export const issuesFn = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ days }).strict().parse(input ?? {}))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireBotDoctorRead } = await import("./bot-doctor/access.server");
    await requireBotDoctorRead();
    const [{ sbFor }, { issuesPage }, { todayIst }] = await Promise.all([
      import("./db.server"), import("./bot-doctor/issues.server"), import("./bot-doctor/run.server"),
    ]);
    return issuesPage(sbFor(), todayIst(), data.days);
  });

export const campaignReportFn = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ batchId: batchId.optional() }).strict().parse(input ?? {}))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireBotDoctorRead } = await import("./bot-doctor/access.server");
    await requireBotDoctorRead();
    const [{ sbFor }, { campaignReport }] = await Promise.all([
      import("./db.server"), import("./bot-doctor/doctor.server"),
    ]);
    return campaignReport(sbFor(), data.batchId);
  });

export const campaignIssuesFn = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ batchId }).strict().parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireBotDoctorRead } = await import("./bot-doctor/access.server");
    await requireBotDoctorRead();
    const [{ sbFor }, { campaignIssues }] = await Promise.all([
      import("./db.server"), import("./bot-doctor/issues.server"),
    ]);
    return campaignIssues(sbFor(), data.batchId);
  });

export const setIssueStatusFn = createServerFn({ method: "POST" })
  .inputValidator((input) => statusInput.parse(input))
  .handler(async ({ data }) => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    const email = await requireAdmin();
    const { sbFor } = await import("./db.server");
    const client = sbFor();
    const { knownBots } = await import("./bot-doctor/doctor.server");
    if (!(await knownBots(client)).includes(data.agent)) throw new Error("Unknown bot");
    const { setIssueStatus } = await import("./bot-doctor/issues.server");
    await setIssueStatus(client, {
      signature: data.signature, agent: data.agent, status: data.status,
      fixedOn: data.fixedOn ?? null, note: data.note ?? null, ref: data.ref ?? null,
    }, email);
    return { ok: true };
  });

export const runIssuesBackfillFn = createServerFn({ method: "POST" })
  .handler(async () => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    await requireAdmin();
    const { sbFor } = await import("./db.server");
    const { scanCallIssues } = await import("./bot-doctor/scan.server");
    return scanCallIssues({ client: sbFor(), limit: 2000, deadline: Date.now() + 45_000 });
  });
