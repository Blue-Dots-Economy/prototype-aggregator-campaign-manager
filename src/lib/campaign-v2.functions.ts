import { createServerFn } from "@tanstack/react-start";
import type { V2SyncStatus } from "./campaign-v2.server";
export type { V2SyncStatus, V2SyncConnection } from "./campaign-v2.server";

/** Pilot-only header freshness (program_sync_state + per-connection times). */
export const fetchV2SyncStatus = createServerFn({ method: "POST" })
  .inputValidator((d: { program: string }) => {
    if (d.program !== "kkb" && d.program !== "dkb") throw new Error("Invalid program");
    return { program: d.program as "kkb" | "dkb" };
  })
  .handler(async ({ data }): Promise<V2SyncStatus> => {
    const { requireSessionRead } = await import("./write-auth.server");
    await requireSessionRead();
    const { loadV2SyncStatus } = await import("./campaign-v2.server");
    return loadV2SyncStatus(data.program);
  });
