import { createServerFn } from "@tanstack/react-start";
import type { LoadedExtras } from "./district-extras.server";
export type { DistrictExtras } from "./district-extras.model";
export type { LoadedExtras } from "./district-extras.server";

/** Counts for My Blue Dots. Same signed credential and registry scope as the rollup: district roles read their district
 *  (UP JFC: its area), an owner reads only its organisation's arms, a coordinator only its own arm. */
export const fetchDistrictExtras = createServerFn({ method: "POST" })
  .inputValidator((d: { instance: string; from?: string | null; to?: string | null; source?: string | null; qr?: string | null; fresh?: boolean }) => {
    if (!["UP", "KA"].includes(d.instance)) throw new Error("Invalid scope");
    for (const value of [d.from, d.to]) if (value != null && (typeof value !== "string" || value.length > 40 || !Number.isFinite(Date.parse(value)))) throw new Error("Invalid date");
    if (d.source != null && !["voice", "qr", "bulk", "self"].includes(d.source)) throw new Error("Invalid source");
    if (d.qr != null && (typeof d.qr !== "string" || !d.qr || d.qr.length > 150)) throw new Error("Invalid QR");
    return { instance: d.instance, from: d.from ?? null, to: d.to ?? null, source: d.source ?? null, qr: d.qr ?? null, fresh: d.fresh === true };
  })
  .handler(async ({ data }): Promise<LoadedExtras> => {
    const { blueDotsScope } = await import("./blue-dots-auth.server");
    const scoped = await blueDotsScope({ instance: data.instance });
    const { loadDistrictExtras, ownerArms } = await import("./district-extras.server");
    // The area filter drops every other arm, the unattributed arm and other coordinators' QR codes.
    const area = scoped.coordinatorId ? [scoped.coordinatorId] : scoped.aggregatorId ? await ownerArms(scoped.instance, scoped.aggregatorId) : scoped.areaCoords;
    return loadDistrictExtras(scoped.instance, { from: data.from, to: data.to, source: data.source, qr: data.qr }, area, data.fresh);
  });
