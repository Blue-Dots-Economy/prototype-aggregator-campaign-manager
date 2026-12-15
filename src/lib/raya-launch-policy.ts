import { agentCity } from "./results-cities";

export const HUBLI_LAUNCH_MESSAGE = "Hubli-Dharwad campaigns are not scheduled from this dashboard.";

export interface RayaLaunchPolicyInput {
  agentId?: string;
  agentName?: string;
  batchId?: string;
  batchName?: string;
  region?: string | null;
  city?: string | null;
  cityCampaign?: string | null;
  language?: string | null;
  contacts?: Array<Record<string, any>>;
}

/** Matches explicit KA markers without treating letters inside unrelated words as a city. */
export function hasHubliLaunchMarker(value: unknown): boolean {
  const text = String(value ?? "").trim();
  if (!text) return false;
  return /hubli|dharwad|kannada|karnataka|ಕನ್ನಡ/i.test(text)
    || /(^|[\s_.:/-])ka($|[\s_.:/-])/i.test(text);
}

/** Pure policy used by every new Raya launch path; reads, sync, stop and update never call it. */
export function rayaLaunchRefusal(input: RayaLaunchPolicyInput): string | null {
  const direct = [input.region, input.city, input.cityCampaign, input.language, input.agentName, input.batchName, input.batchId];
  if (direct.some(hasHubliLaunchMarker)) return HUBLI_LAUNCH_MESSAGE;
  if (input.agentId) {
    if (hasHubliLaunchMarker(input.agentId)) return HUBLI_LAUNCH_MESSAGE;
    const city = agentCity({
      agent_id: input.agentId,
      name: input.agentName ?? input.agentId,
      language: input.language,
    });
    if (city === "hubli") return HUBLI_LAUNCH_MESSAGE;
  }
  for (const contact of input.contacts ?? []) {
    if ([contact["_region"], contact["region"], contact["city"], contact["city_campaign"], contact["district"], contact["language"]].some(hasHubliLaunchMarker)) {
      return HUBLI_LAUNCH_MESSAGE;
    }
  }
  return null;
}
