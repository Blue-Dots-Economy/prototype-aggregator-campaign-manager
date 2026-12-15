import { agentCity, CITY_LABELS, type ResultsCity } from "@/lib/results-cities";

export const AUTOPILOT_CITIES = ["gzb", "hubli"] as const;
// Hubli campaigns run on another platform; owner decision 2026-12-15.
export const SCHEDULED_CITIES = ["gzb"] as const;
export type AutopilotCity = (typeof AUTOPILOT_CITIES)[number];
export function isScheduledCity(city: string): city is (typeof SCHEDULED_CITIES)[number] {
  return (SCHEDULED_CITIES as readonly string[]).includes(city);
}
export type AutopilotProgram = "kkb" | "dkb";
export { CITY_LABELS };

export interface AutopilotAgent {
  agent_id: string;
  name: string;
  program: string;
}

export interface AutopilotCampaignRule {
  city: AutopilotCity;
  agentId: string;
  agentName: string;
  program: AutopilotProgram;
  audience: "seekers" | "employers";
  region: string;
  weekdays: number[];
}

export const AUTOPILOT_DEFAULTS = {
  cap: 20,
  cooldown: 7,
  avgMin: 2,
  restDays: 15,
  restDaysEmployers: 7,
  notInterestedDays: 90,
  hardEvenings: 3,
  hardRest: 60,
  retireEvenings: 5,
  buildCutoff: "16:45",
  callingWindow: "17:00–21:00 IST",
  approvalDeadline: "20:00 IST",
} as const;

export function defaultCampaignRules(agents: AutopilotAgent[]): AutopilotCampaignRule[] {
  return agents.flatMap((agent) => {
    if (agent.program !== "kkb" && agent.program !== "dkb") return [];
    const city = agentCity(agent)
      ?? (/ghaziabad/i.test(agent.name) ? "gzb" : /hubli|dharwad/i.test(agent.name) ? "hubli" : null);
    if (!city) return [];
    const program: AutopilotProgram = agent.program === "dkb" ? "dkb" : "kkb";
    return [{
      city,
      agentId: agent.agent_id,
      agentName: agent.name,
      program,
      audience: program === "dkb" ? "employers" as const : "seekers" as const,
      region: city,
      weekdays: program === "dkb" ? [1] : [1, 2, 3, 4, 5, 6],
    }];
  }).sort((a, b) => a.city.localeCompare(b.city) || a.program.localeCompare(b.program) || a.agentName.localeCompare(b.agentName));
}

/** The master source uses display regions; the editable source defaults retain gzb/hubli. */
export function masterRegion(region: string): string {
  if (region === "gzb") return "Ghaziabad";
  if (region === "hubli") return "Hubli-Dharwad";
  return region;
}

export function weekdayIst(day: string): number {
  const jsDay = new Date(`${day}T12:00:00+05:30`).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

export function istDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

export function cityLabel(city: string): string {
  return CITY_LABELS[city as ResultsCity] ?? city;
}
