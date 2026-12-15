import type { ResultsCity } from "@/lib/results-cities";
import type { ResultsAgent } from "@/lib/results.types";
import { cityCalls } from "./city-rollup";

export type HomeCalls = { calls: number; answered: number; applied: number; newJobs: number };

/** Home's call tiles: the chosen cities' bots added up. `voicemail` is connected calls that reached voicemail, by agent id. */
export function homeCalls(agents: ResultsAgent[], voicemail: Record<string, number>, codes: ResultsCity[]): HomeCalls {
  return codes.reduce<HomeCalls>((t, code) => {
    const c = cityCalls(agents, voicemail, code);
    return { calls: t.calls + c.calls, answered: t.answered + c.answered, applied: t.applied + c.applied, newJobs: t.newJobs + (c.dkb.metrics.counts["New job posted"] ?? 0) };
  }, { calls: 0, answered: 0, applied: 0, newJobs: 0 });
}
