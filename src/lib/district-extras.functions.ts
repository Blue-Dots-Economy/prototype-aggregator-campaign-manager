import { createServerFn } from "@tanstack/react-start";
import type { DistrictExtras, DistrictQr, QrFields } from "./district-extras.model";
export type { DistrictExtras } from "./district-extras.model";

/** District-wide counts for My Blue Dots. Same signed credential and registry scope as the rollup; district roles only. */
export const fetchDistrictExtras = createServerFn({ method: "POST" })
  .inputValidator((d: { instance: string; from?: string | null; to?: string | null; source?: string | null; qr?: string | null; fresh?: boolean }) => {
    if (!["UP", "KA"].includes(d.instance)) throw new Error("Invalid scope");
    for (const value of [d.from, d.to]) if (value != null && (typeof value !== "string" || value.length > 40 || !Number.isFinite(Date.parse(value)))) throw new Error("Invalid date");
    if (d.source != null && !["voice", "qr", "bulk", "self"].includes(d.source)) throw new Error("Invalid source");
    if (d.qr != null && (typeof d.qr !== "string" || !d.qr || d.qr.length > 150)) throw new Error("Invalid QR");
    return { instance: d.instance, from: d.from ?? null, to: d.to ?? null, source: d.source ?? null, qr: d.qr ?? null, fresh: d.fresh === true };
  })
  .handler(async ({ data }): Promise<DistrictExtras & { qrs: DistrictQr[]; qrArms: DistrictExtras["arms"]; qrFields: Record<string, QrFields>; coordDistricts: Record<string, string> }> => {
    const { blueDotsScope } = await import("./blue-dots-auth.server");
    const scoped = await blueDotsScope({ instance: data.instance });
    // Owner and coordinator logins are narrowed to their own arm; these counts are district-wide.
    if (scoped.aggregatorId || scoped.coordinatorId) throw new Error("Unauthorized");
    const { loadDistrictExtras } = await import("./district-extras.server");
    return loadDistrictExtras(scoped.instance, data, scoped.areaCoords, data.fresh);
  });

/** District of each coordinator in the owner's own organisation, for the owner page's district breakdown.
 *  Owner logins are pinned to their own organisation by blueDotsScope; admins may name one. Every other role is refused. */
export const fetchOwnerCoordDistricts = createServerFn({ method: "POST" })
  .inputValidator((d: { instance: string; aggregatorId?: string | null }) => {
    if (!["UP", "KA"].includes(d.instance)) throw new Error("Invalid scope");
    if (d.aggregatorId != null && (typeof d.aggregatorId !== "string" || !d.aggregatorId || d.aggregatorId.length > 150)) throw new Error("Invalid organisation");
    return { instance: d.instance, aggregatorId: d.aggregatorId ?? null };
  })
  .handler(async ({ data }): Promise<Record<string, string>> => {
    const { blueDotsScope } = await import("./blue-dots-auth.server");
    const scoped = await blueDotsScope({ instance: data.instance, aggregatorId: data.aggregatorId });
    if (!scoped.aggregatorId || scoped.coordinatorId || scoped.areaCoords) throw new Error("Unauthorized");
    const { ownerCoordDistricts } = await import("./district-extras.server");
    return ownerCoordDistricts(scoped.instance, scoped.aggregatorId);
  });
