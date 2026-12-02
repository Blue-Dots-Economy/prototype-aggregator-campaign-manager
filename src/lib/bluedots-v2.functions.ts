import { createServerFn } from "@tanstack/react-start";
import type { V2District } from "./bluedots-v2.server";
export type { V2District, V2Qr, V2QrExtra, V2Fields, V2CoordJobs } from "./bluedots-v2.server";

/** Pilot-only district extras for My Blue Dots V2 (masked names, jobs/openings, per-QR breakup). */
export const fetchV2District = createServerFn({ method: "POST" })
  .inputValidator((d: { instance: string; from?: string | null; to?: string | null; source?: string | null }) => {
    if (!["UP", "KA"].includes(d.instance)) throw new Error("Invalid scope");
    for (const value of [d.from, d.to]) if (value != null && (typeof value !== "string" || value.length > 40 || !Number.isFinite(Date.parse(value)))) throw new Error("Invalid date");
    if (d.source != null && !["voice", "qr", "bulk", "self"].includes(d.source)) throw new Error("Invalid source");
    return { instance: d.instance, from: d.from ?? null, to: d.to ?? null, source: d.source ?? null };
  })
  .handler(async ({ data }): Promise<V2District> => {
    const { requireV2Pilot, loadV2District } = await import("./bluedots-v2.server");
    const instance = await requireV2Pilot(data.instance);
    return loadV2District(instance, data);
  });
