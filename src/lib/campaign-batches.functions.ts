import { createServerFn } from "@tanstack/react-start";
import type { CampaignBatchHeader, CampaignBatchPeer, CampaignBatchStat, CampaignDeepData } from "./campaign-deep";

export type { CampaignBatchHeader, CampaignBatchPeer, CampaignBatchStat, CampaignDeepData } from "./campaign-deep";
export interface BatchDeepResult { batch: CampaignBatchHeader; deep: CampaignDeepData; peers: CampaignBatchPeer[] }
export interface CampaignDeepResult { batchIds: string[]; deep?: CampaignDeepData }

type Program = "kkb" | "dkb";
function program(value: unknown): Program {
  if (value !== "kkb" && value !== "dkb") throw new Error("Invalid program");
  return value;
}
function batchId(value: unknown): string {
  if (typeof value !== "string" || !/^[\w-]{1,64}$/.test(value)) throw new Error("Invalid batch id");
  return value;
}
function statsInput(data: { program: Program; batchIds: string[] }) {
  const ids = data.batchIds;
  if (!Array.isArray(ids) || ids.length > 100) throw new Error("Between 0 and 100 batch ids are required");
  return { program: program(data.program), batchIds: [...new Set(ids.map(batchId))] };
}
function deepInput(data: { program: Program; batchId: string }) {
  return { program: program(data.program), batchId: batchId(data.batchId) };
}
function campaignInput(data: { program: Program; campaignType: string; date: string }) {
  if (typeof data.campaignType !== "string" || !data.campaignType.trim() || data.campaignType.length > 128) throw new Error("Invalid campaign type");
  if (typeof data.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.date) || Number.isNaN(Date.parse(`${data.date}T00:00:00Z`))) throw new Error("Invalid campaign date");
  return { program: program(data.program), campaignType: data.campaignType, date: data.date };
}

export const getBatchCallStats = createServerFn({ method: "GET" })
  .inputValidator(statsInput)
  .handler(async ({ data }): Promise<CampaignBatchStat[]> => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { loadBatchCallStats } = await import("./campaign-batches.server");
    return loadBatchCallStats(data);
  });
export const getBatchDeep = createServerFn({ method: "GET" })
  .inputValidator(deepInput)
  .handler(async ({ data }): Promise<BatchDeepResult | null> => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { loadBatchDeep } = await import("./campaign-batches.server");
    return loadBatchDeep(data);
  });
export const getCampaignDeep = createServerFn({ method: "GET" })
  .inputValidator(campaignInput)
  .handler(async ({ data }): Promise<CampaignDeepResult> => {
    const { requirePilot } = await import("./write-auth.server"); await requirePilot();
    const { loadCampaignDeep } = await import("./campaign-batches.server");
    return loadCampaignDeep(data);
  });
