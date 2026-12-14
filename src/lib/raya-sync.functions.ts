import { createServerFn } from "@tanstack/react-start";
import type { RayaProgram, RayaSyncResult, RayaSyncStatus, RayaSyncTrigger } from "./raya-sync.server";

export type { RayaSyncResult } from "./raya-sync.server";

export interface RayaRunDto {
  id: number;
  trigger: RayaSyncTrigger;
  started_at: string;
  finished_at: string | null;
  status: RayaSyncStatus;
  batches: number;
  calls: number;
  error: string | null;
}

export interface RayaAgentHealthDto {
  agent_id: string;
  name: string;
  program: RayaProgram;
  last_call_at: string | null;
  synced_at: string | null;
  raya_total: number | null;
  total_at: string | null;
  resume_offset: number | null;
  active: boolean;
  stored_count: number;
}

export interface SheetsSyncDto {
  program: string;
  last_synced_at: string | null;
  row_count: number;
  status: string;
  last_error: string | null;
}

export interface RayaSyncDashboardDto {
  lastSuccess: string | null;
  latestRun: RayaRunDto | null;
  runActive: boolean;
  callsTotal: number;
  calls24h: number;
  callsMissingDetails: number;
  batchesTotal: number;
  agentsTracked: number;
  agents: RayaAgentHealthDto[];
  runs: RayaRunDto[];
  sheets: SheetsSyncDto[];
}

export const fetchRayaSyncDashboard = createServerFn({ method: "GET" })
  .handler(async (): Promise<RayaSyncDashboardDto> => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    await requireAdmin();
    const { loadRayaSyncDashboard } = await import("./raya-sync.server");
    return await loadRayaSyncDashboard() as RayaSyncDashboardDto;
  });

export const runRayaSyncNow = createServerFn({ method: "POST" })
  .handler(async (): Promise<RayaSyncResult> => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    await requireAdmin();
    const { performRayaSync } = await import("./raya-sync.server");
    const { withAutopilotStatusRefresh } = await import("./autopilot/after-raya-sync.server");
    return withAutopilotStatusRefresh(await performRayaSync({ trigger: "manual" }));
  });

export const runRayaBackfill = createServerFn({ method: "POST" })
  .handler(async (): Promise<RayaSyncResult> => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { requireAdmin } = await import("./write-auth.server");
    await requireAdmin();
    const { performRayaSync } = await import("./raya-sync.server");
    const { withAutopilotStatusRefresh } = await import("./autopilot/after-raya-sync.server");
    return withAutopilotStatusRefresh(await performRayaSync({ trigger: "backfill" }));
  });
