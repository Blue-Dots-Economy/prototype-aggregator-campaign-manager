import type { AutopilotCampaignRule, AutopilotCity } from "./model";
import type { AutopilotStatus } from "./status";

export interface PlanContact {
  contact_name: string;
  contact_phone: string;
  country_code: string;
  status: AutopilotStatus;
}

export interface PlanItemDto {
  id: number;
  position: number;
  agentId: string;
  agentName: string;
  audience: string;
  people: number;
  concurrency: number;
  why: Record<string, number>;
  leftOut: Record<string, number>;
  contacts: PlanContact[];
  hasMore: boolean;
  batchId: string | null;
  launchStatus: "scheduled" | "started" | "created" | "skipped" | "failed" | null;
  launchError: string | null;
}

export interface PlanDetailDto {
  id: number;
  city: AutopilotCity;
  day: string;
  status: string;
  lines: number;
  warnings: string[];
  builtAt: string | null;
  completedAt: string | null;
  approvedAt: string | null;
  removedOnApprove: number | null;
  items: PlanItemDto[];
  page: number;
}

export interface PlanSummaryDto {
  id: number;
  city: AutopilotCity;
  day: string;
  status: string;
  lines: number;
  warnings: string[];
  builtAt: string | null;
  completedAt: string | null;
  lists: number;
  people: number;
  launchStatus: "scheduled" | "started" | "failed" | null;
  failedLists: number;
}

export interface TonightDto {
  day: string;
  plans: PlanSummaryDto[];
  manualBatches: Array<{ batchId: string; name: string | null; agent: string | null; program: string }>;
  lastNight: { calls: number; connected: number; people: number };
}

export interface ContactLookupDto {
  status: string;
  reason: string;
  nextDue: string | null;
  program: string | null;
  evenings: number;
  answeredEvenings: number;
  lastDay: string | null;
  updatedAt: string;
}

export interface AutopilotSettingsDto {
  campaigns: AutopilotCampaignRule[];
  agents: Array<{ agentId: string; name: string; program: string }>;
  defaults: typeof import("./model").AUTOPILOT_DEFAULTS;
  updatedAt: string | null;
  updatedBy: string | null;
}
