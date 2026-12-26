import { createServerFn } from "@tanstack/react-start";

// Same project as the program's metrics, so a per-program cutover reads and saves targets there too.
async function sb(program: string) {
  const { sbFor } = await import("@/lib/db.server");
  return sbFor(program);
}

export interface NorthStarConfigRow {
  key: string;
  threshold: number | null;
  enabled: boolean;
  sort: number;
}

export const fetchNorthStar = createServerFn({ method: "GET" })
  .inputValidator((d: { program: string }) => d)
  .handler(async ({ data }): Promise<NorthStarConfigRow[]> => {
    const { requireSessionRead } = await import("./write-auth.server");
    await requireSessionRead();
    const client = await sb(data.program);
    const { data: rows, error } = await client
      .from("north_star_config")
      .select("key, threshold, enabled, sort")
      .eq("program", data.program)
      .order("sort", { ascending: true });
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r: Record<string, unknown>) => ({
      key: String(r.key),
      threshold: r.threshold == null ? null : Number(r.threshold),
      enabled: r.enabled !== false,
      sort: Number(r.sort) || 0,
    }));
  });

// Keys NorthStarMetrics shows; anything else would be an orphan row.
const NORTH_STAR_KEYS = new Set(["pickup_to_app", "highintent_to_app", "pickup_to_highintent", "jobsshown_to_app"]);

export const saveNorthStar = createServerFn({ method: "POST" })
  .inputValidator((d: { program: string; key: string; threshold: number | null; enabled?: boolean }) => {
    if (!NORTH_STAR_KEYS.has(d.key)) throw new Error("Unknown North Star metric");
    if (d.threshold !== null && !(typeof d.threshold === "number" && Number.isFinite(d.threshold) && d.threshold >= 0 && d.threshold <= 100)) {
      throw new Error("Target must be between 0 and 100");
    }
    return d;
  })
  .handler(async ({ data }) => {
    const { requireWriteAccess } = await import("./write-auth.server");
    await requireWriteAccess();
    const { campaignReadScope } = await import("./blue-dots-auth.server");
    const scope = await campaignReadScope({ ...data, cityCampaign: undefined as string | undefined });
    if (scope.cityCampaign) throw new Error("This account is read-only.");
    const client = await sb(data.program);
    const { error } = await client.from("north_star_config").upsert(
      {
        program: data.program,
        key: data.key,
        threshold: data.threshold,
        enabled: data.enabled ?? true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "program,key" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });
