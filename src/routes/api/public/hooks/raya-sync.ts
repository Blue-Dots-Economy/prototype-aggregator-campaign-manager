import { createFileRoute } from "@tanstack/react-router";
import { performRayaSync, rayaSyncSecretRejection } from "@/lib/raya-sync.server";

// External scheduler only. The shared secret is mandatory; an unset secret fails closed.
export const Route = createFileRoute("/api/public/hooks/raya-sync")({
  server: {
    handlers: {
      GET: async () => Response.json({ ok: false, error: "Method not allowed" }, {
        status: 405,
        headers: { Allow: "POST" },
      }),
      POST: async ({ request }) => {
        const rejection = await rayaSyncSecretRejection(request);
        if (rejection) return rejection;
        const { withAutopilotStatusRefresh } = await import("@/lib/autopilot/after-raya-sync.server");
        const run = await withAutopilotStatusRefresh(await performRayaSync({ trigger: "cron" }));
        return Response.json({
          ok: run.status === "ok",
          run: {
            id: run.id,
            status: run.status,
            calls: run.calls,
            batches: run.batches,
            error: run.error,
          },
        }, { status: run.status === "failed" ? 500 : 200 });
      },
    },
  },
});
