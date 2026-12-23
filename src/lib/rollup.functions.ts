import { createServerFn } from "@tanstack/react-start";
import type { DistrictRollup } from "./rollup.model";

export type { DistrictRollup, RollupOrg, RollupCoordinator, RollupMember, RollupStats } from "./rollup.model";
export { statsFor } from "./rollup.model";

export const fetchDistrictRollup = createServerFn({ method: "POST" })
  .inputValidator((d: { instance: string; aggregatorId?: string | null; coordinatorId?: string | null; offset?: number; from?: string | null; to?: string | null; source?: string | null }) => ({
    instance: d.instance === "KA" ? "KA" : d.instance === "UP" ? "UP" : "",
    aggregatorId: typeof d.aggregatorId === "string" && d.aggregatorId.length <= 150 ? d.aggregatorId : null,
    coordinatorId: typeof d.coordinatorId === "string" && d.coordinatorId.length <= 150 ? d.coordinatorId : null,
    offset: Number.isSafeInteger(d.offset) && (d.offset ?? 0) >= 0 ? d.offset ?? 0 : 0,
    from: typeof d.from === "string" && d.from.length <= 40 && Number.isFinite(new Date(d.from).getTime()) ? d.from : null,
    to: typeof d.to === "string" && d.to.length <= 40 && Number.isFinite(new Date(d.to).getTime()) ? d.to : null,
    source: ["voice", "qr", "bulk", "self"].includes(d.source ?? "") ? d.source ?? null : null,
  }))
  .handler(async ({ data }): Promise<DistrictRollup> => {
    if (!data.instance) return { available: false };
    const { blueDotsScope } = await import("./blue-dots-auth.server");
    const scoped = await blueDotsScope(data);
    const { loadDistrictRollup } = await import("./rollup.server");
    return loadDistrictRollup(scoped.instance, scoped.aggregatorId, data.offset, scoped.coordinatorId, data.from, data.to, data.source, scoped.areaCoords);
  });

export const fetchArmMembers = createServerFn({ method: "POST" })
  .inputValidator((d: { instance: string; orgId?: string; coordinatorId?: string; kind: "all" | "seeker" | "provider" }) => {
    if (!["UP", "KA"].includes(d.instance) || !["all", "seeker", "provider"].includes(d.kind) || (d.orgId?.length ?? 0) > 150 || (d.coordinatorId?.length ?? 0) > 150) throw new Error("Invalid participant scope");
    return d;
  })
  .handler(async ({ data }) => {
    const { blueDotsScope } = await import("./blue-dots-auth.server");
    const scoped = await blueDotsScope({ instance: data.instance, aggregatorId: data.orgId, coordinatorId: data.coordinatorId });
    // An area-limited login opens participants one coordinator at a time; a whole organisation may span other areas.
    if (scoped.areaCoords) throw new Error("Unauthorized");
    const { loadArmMembers } = await import("./rollup.server");
    return loadArmMembers({ ...scoped, kind: data.kind });
  });

export const isOrgId = (s?: string | null) => !!s && /^org_[0-9a-f-]+$/i.test(s);
