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
      note: `Inbound calls are matched to ${f.state === "GZB" ? "Ghaziabad" : "Hubli-Dharwad"} by campaign name (${campaign}) because region tags can be incomplete. These are call records, not live aggregator or QR-registration totals.`,
    };
  }
  if (program === "kkb" && f.state !== "all") {
    return {
      filters: f,
      note: "District is inferred from city or call language. Calls without either tag may be excluded. Choose Inbound to use the district-specific inbound campaign name.",
    };
  }
  return { filters: f, note: null };
}
