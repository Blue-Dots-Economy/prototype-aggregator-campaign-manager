import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const input = z.object({ job: z.enum(["build", "refill", "expire"]), force: z.enum(["0", "1"]).default("0") }).strict();

async function handler(request: Request): Promise<Response> {
  const { autopilotSecretRejection, runAutopilotCron } = await import("@/lib/autopilot/cron.server");
  const rejected = await autopilotSecretRejection(request);
  if (rejected) return rejected;
  const parsed = input.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ ok: false, error: "Use job=build, refill or expire" }, { status: 400 });
  try {
    const result = await runAutopilotCron(parsed.data.job, parsed.data.force === "1");
    console.log("[autopilot cron]", JSON.stringify(result));
    return Response.json({ ok: true, ...result });
  } catch {
    return Response.json({ ok: false, error: "Autopilot job failed" }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/cron/autopilot")({
  server: { handlers: { GET: ({ request }) => handler(request), POST: ({ request }) => handler(request) } },
});
