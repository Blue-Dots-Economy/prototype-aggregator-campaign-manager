// Pilot-only filter translation for Campaign Overview. Pure, client-safe.
import type { OverviewFilterValue } from "@/components/metrics/OverviewFilters";

export type PilotFilters = OverviewFilterValue & { campaign?: string | null };

/** KKB inbound rows carry no city or language, so the shared region filter drops them all.
 *  Their campaign name names the district, so the pilot scopes by that instead. */
export const KKB_INBOUND_CAMPAIGN: Record<"GZB" | "KA", string> = {
  GZB: "inbound_gzb_hindi",
  KA: "inbound_hubli_kannada",
};

export function pilotFilters(program: string, f: OverviewFilterValue): { filters: PilotFilters; note: string | null } {
  if (program === "kkb" && f.channel === "inbound" && f.state !== "all") {
    const campaign = KKB_INBOUND_CAMPAIGN[f.state];
    return {
      filters: { ...f, state: "all", campaign },
      note: `Inbound calls have no city or language tagged, so they are matched to ${f.state === "GZB" ? "Ghaziabad" : "Hubli-Dharwad"} by their campaign name (${campaign}).`,
    };
  }
  if (program === "kkb" && f.state !== "all") {
    return {
      filters: f,
      note: "District is inferred from call language, so inbound calls and outbound calls with no language recorded are not counted here. Choose Inbound to see this district's inbound calls.",
    };
  }
  return { filters: f, note: null };
}
