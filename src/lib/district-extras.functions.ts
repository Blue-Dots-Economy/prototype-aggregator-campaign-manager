import { createServerFn } from "@tanstack/react-start";
import type { LoadedExtras, NumberRecords } from "./district-extras.server";
import { METRICS, type Metric } from "./bluedots-records.model";
export type { DistrictExtras } from "./district-extras.model";
export type { LoadedExtras, NumberRecords } from "./district-extras.server";
export type { Metric, RoleRow, TopGap, ZoneRow } from "./bluedots-records.model";

/** Counts for My Blue Dots. Same signed credential and registry scope as the rollup: district roles read their district
 *  (UP JFC: its area), an owner reads only its organisation's arms, a coordinator only its own arm. */
export const fetchDistrictExtras = createServerFn({ method: "POST" })
  .inputValidator((d: { instance: string; from?: string | null; to?: string | null; source?: string | null; qr?: string | null; fresh?: boolean; /** The period before, counted from the same read. */ before?: { from: string; to: string } | null }) => {
    if (!["UP", "KA"].includes(d.instance)) throw new Error("Invalid scope");
    for (const value of [d.from, d.to, ...(d.before ? [d.before.from ?? "", d.before.to ?? ""] : [])]) if (value != null && (typeof value !== "string" || value.length > 40 || !Number.isFinite(Date.parse(value)))) throw new Error("Invalid date");
    if (d.source != null && !["voice", "qr", "bulk", "self"].includes(d.source)) throw new Error("Invalid source");
    if (d.qr != null && (typeof d.qr !== "string" || !d.qr || d.qr.length > 150)) throw new Error("Invalid QR");
    return { instance: d.instance, from: d.from ?? null, to: d.to ?? null, source: d.source ?? null, qr: d.qr ?? null, fresh: d.fresh === true, before: d.before ? { from: d.before.from, to: d.before.to } : null };
  })
  .handler(async ({ data }): Promise<LoadedExtras> => {
    const { blueDotsScope } = await import("./blue-dots-auth.server");
    const scoped = await blueDotsScope({ instance: data.instance });
    const { loadDistrictExtras } = await import("./district-extras.server");
    return loadDistrictExtras(scoped.instance, { from: data.from, to: data.to, source: data.source, qr: data.qr }, await areaOf(scoped), data.fresh, data.before);
  });

/** Top jobs for a picked district, organisation or coordinator: only the picked coordinators the login may already read. */
export const fetchTopJobs = createServerFn({ method: "POST" })
  .inputValidator((d: { instance: string; from?: string | null; to?: string | null; source?: string | null; ids: string[] }) => {
    if (!["UP", "KA"].includes(d.instance)) throw new Error("Invalid scope");
    for (const value of [d.from, d.to]) if (value != null && (typeof value !== "string" || value.length > 40 || !Number.isFinite(Date.parse(value)))) throw new Error("Invalid date");
    if (d.source != null && !["voice", "qr", "bulk", "self"].includes(d.source)) throw new Error("Invalid source");
    if (!Array.isArray(d.ids) || d.ids.length > 2000 || d.ids.some(i => typeof i !== "string" || !i || i.length > 150)) throw new Error("Invalid rows");
    return { instance: d.instance, from: d.from ?? null, to: d.to ?? null, source: d.source ?? null, ids: d.ids };
  })
  .handler(async ({ data }) => {
    const { blueDotsScope } = await import("./blue-dots-auth.server");
    const scoped = await blueDotsScope({ instance: data.instance });
    const area = await areaOf(scoped);
    const { loadTopJobs } = await import("./district-extras.server");
    return loadTopJobs(scoped.instance, { from: data.from, to: data.to, source: data.source }, area ? data.ids.filter(id => area.includes(id)) : data.ids);
  });

/** The area a login may read: a coordinator its arm, an owner its organisation's arms, a UP JFC its coordinators, others the district. */
async function areaOf(scoped: { instance: string; aggregatorId?: string | null; coordinatorId?: string | null; areaCoords?: string[] }) {
  const { ownerArms } = await import("./district-extras.server");
  // The area filter drops every other arm, the unattributed arm and other coordinators' QR codes.
  return scoped.coordinatorId ? [scoped.coordinatorId] : scoped.aggregatorId ? await ownerArms(scoped.instance, scoped.aggregatorId) : scoped.areaCoords;
}

/** The records behind one number on My Blue Dots ("What this number is made of"). Same scope and filters as the counts;
 *  `ids` narrows to rows the login can already see. Job seekers are a short reference only: no names or mobiles. */
export const fetchNumberRecords = createServerFn({ method: "POST" })
  .inputValidator((d: { instance: string; metric: string; from?: string | null; to?: string | null; source?: string | null; ids?: string[] | null; byQr?: boolean; within?: string[] | null }) => {
    if (!["UP", "KA"].includes(d.instance)) throw new Error("Invalid scope");
    if (!METRICS.includes(d.metric as Metric)) throw new Error("Invalid number");
    for (const value of [d.from, d.to]) if (value != null && (typeof value !== "string" || value.length > 40 || !Number.isFinite(Date.parse(value)))) throw new Error("Invalid date");
    if (d.source != null && !["voice", "qr", "bulk", "self"].includes(d.source)) throw new Error("Invalid source");
    for (const list of [d.ids, d.within]) if (list != null && (!Array.isArray(list) || list.length > 2000 || list.some(i => typeof i !== "string" || !i || i.length > 150))) throw new Error("Invalid rows");
    return { instance: d.instance, metric: d.metric as Metric, from: d.from ?? null, to: d.to ?? null, source: d.source ?? null, ids: d.ids ?? null, byQr: d.byQr === true, within: d.within ?? null };
  })
  .handler(async ({ data }): Promise<NumberRecords> => {
    const { blueDotsScope } = await import("./blue-dots-auth.server");
    const scoped = await blueDotsScope({ instance: data.instance });
    const { loadNumberRecords } = await import("./district-extras.server");
    return loadNumberRecords(scoped.instance, data.metric, { from: data.from, to: data.to, source: data.source }, await areaOf(scoped), data.ids, data.byQr, data.within);
  });
