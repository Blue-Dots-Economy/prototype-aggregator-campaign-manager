import { z } from "zod";

export const campaignRuleInput = z.object({
  city: z.enum(["gzb", "hubli"]),
  agentId: z.string().min(1).max(100),
  program: z.enum(["kkb", "dkb"]),
  region: z.string().trim().min(1).max(80),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
}).strict();

export const campaignRulesInput = z.array(campaignRuleInput).max(20);

export const editItemInput = z.object({
  itemId: z.number().int().positive(),
  people: z.number().int().min(0).max(100_000).optional(),
  lines: z.number().int().min(0).max(20).optional(),
  dropPhone: z.string().max(30).optional(),
  remove: z.boolean().optional(),
}).strict();

export const calendarDayInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((day) => {
  const parsed = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}, "Invalid calendar date");
