import type { ResultsCity } from "@/lib/results-cities";
import type { ResultsAgent } from "@/lib/results.types";
import { answeredCalls } from "./bots-funnel";

export type HomeCalls = { calls: number; answered: number; applied: number; newJobs: number };

/**
 * Home's call tiles. `codes` null = every bot, including bots with no city mapped, so the all-cities total
 * matches the Results and Calls pages. `voicemail` is connected calls that reached voicemail, by agent id.
 */
export function homeCalls(agents: ResultsAgent[], voicemail: Record<string, number>, codes: ResultsCity[] | null): HomeCalls {
  return agents
    .filter((a) => !codes || (a.city !== null && codes.includes(a.city)))
    .reduce<HomeCalls>((t, a) => ({
      calls: t.calls + a.calls,
      answered: t.answered + answeredCalls(a.connected, voicemail[a.agent_id] ?? 0),
      applied: t.applied + (a.program === "kkb" ? a.applied : 0),
      newJobs: t.newJobs + (a.program === "dkb" ? a.counts["New job posted"] ?? 0 : 0),
    }), { calls: 0, answered: 0, applied: 0, newJobs: 0 });
}
