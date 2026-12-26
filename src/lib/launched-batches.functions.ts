// Records campaign metadata for each Raya batch launched from the wizard.
// The staging export joins on batch_id to stamp campaign columns onto rows.

import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";

function sb() {
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

export type { LaunchedBatchRow } from "./launched-batches.server";

export const recordLaunchedBatch = createServerFn({ method: "POST" })
  .inputValidator(
    (d: import("./launched-batches.server").RecordLaunchedBatchInput) => {
      if (!d.batchId) throw new Error("batchId required");
      if (!d.program) throw new Error("program required");
      return d;
    },
  )
  .handler(async ({ data }) => {
    const { requireAdmin } = await import("./write-auth.server");
    await requireAdmin();
    const { saveLaunchedBatch } = await import("./launched-batches.server");
    return saveLaunchedBatch(data);
  });

export const getNextCampaignDay = createServerFn({ method: "GET" })
  .inputValidator((d: { program: string }) => {
    if (!d.program) throw new Error("program required");
    return d;
  })
  .handler(async ({ data }) => {
    const { requireSessionRead } = await import("./write-auth.server");
    await requireSessionRead();
    const c = sb();
    const { data: rows, error } = await c
      .from("launched_batches")
      .select("campaign_day")
      .eq("program", data.program)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message); // never guess "Day 1" on a failed read
    let maxN = 0;
    for (const r of rows ?? []) {
      const m = String((r as any).campaign_day ?? "").match(/(\d+)/);
      if (m) maxN = Math.max(maxN, Number(m[1]));
    }
    return { next: `Day ${maxN + 1}` };
  });
