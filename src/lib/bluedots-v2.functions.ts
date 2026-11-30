import { createServerFn } from "@tanstack/react-start";
import type { V2District } from "./bluedots-v2.server";
export type { V2District, V2Qr, V2QrExtra, V2Fields, V2CoordJobs } from "./bluedots-v2.server";

/** Pilot-only district extras for My Blue Dots V2 (masked names, jobs/openings, per-QR breakup). */
export const fetchV2District = createServerFn({ method: "POST" })
  .inputValidator((d: { instance: string }) => {
    if (!["UP", "KA"].includes(d.instance)) throw new Error("Invalid scope");
    return { instance: d.instance };
  })
  .handler(async ({ data }): Promise<V2District> => {
    const { requireV2Pilot, loadV2District } = await import("./bluedots-v2.server");
    const instance = await requireV2Pilot(data.instance);
    return loadV2District(instance);
  });
