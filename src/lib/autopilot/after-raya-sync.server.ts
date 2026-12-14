import type { RayaSyncResult } from "@/lib/raya-sync.server";
import { istDay } from "./model";
import { refreshAutopilotStatuses } from "./status-refresh.server";

/** Every successful manual, backfill or cron sync refreshes statuses before reporting success. */
export async function withAutopilotStatusRefresh(run: RayaSyncResult): Promise<RayaSyncResult> {
  if (run.status !== "ok") return run;
  try {
    await refreshAutopilotStatuses(istDay());
    return run;
  } catch {
    return { ...run, status: "partial", error: "Autopilot contact status refresh failed" };
  }
}
