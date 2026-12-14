import { createFileRoute } from "@tanstack/react-router";
import { botDoctorSecretRejection, performBotDoctorRun } from "@/lib/bot-doctor/run.server";

export const Route = createFileRoute("/api/public/hooks/bot-doctor")({
  server: {
    handlers: {
      GET: async () => Response.json({ ok: false, error: "Method not allowed" }, {
        status: 405, headers: { Allow: "POST" },
      }),
      POST: async ({ request }) => {
        const rejection = await botDoctorSecretRejection(request);
        if (rejection) return rejection;
        const counts = await performBotDoctorRun();
        return Response.json({ ok: true, ...counts });
      },
    },
  },
});
