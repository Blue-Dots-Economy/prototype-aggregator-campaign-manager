import type { CallRow } from "@/programs/data";
export interface SheetReadScope { cityCampaign?: string; dateFrom?: string; dateTo?: string | null; state?: string; campaignType?: string; campaign?: string | null }
/** Apply the verified campaign scope before returning any sheet row or detail. */
export function withinSheetScope(row: CallRow, scope: SheetReadScope): boolean {
  // Ghaziabad = city Ghaziabad or Samadhan (Samadhan bot calls are UP), or a Hindi call, as in the campaign RPCs' GZB state.
  const isGzb = row.city_campaign === "Ghaziabad" || row.city_campaign === "Samadhan" || (row.language ?? "").trim().toLowerCase() === "hindi";
  if (scope.cityCampaign && (scope.cityCampaign === "Ghaziabad" ? !isGzb : row.city_campaign !== scope.cityCampaign)) return false;
  if (scope.dateFrom && (!row.campaign_date || row.campaign_date < scope.dateFrom)) return false;
  if (scope.dateTo && (!row.campaign_date || row.campaign_date > scope.dateTo)) return false;
  if (scope.state && scope.state !== "all") {
    if (scope.state === "GZB") { if (!isGzb) return false; }
    else if (scope.state !== "KA" || row.city_campaign !== "Hubli-Dharwad") return false;
  }
  if (scope.campaignType && scope.campaignType !== "all" && row.campaign_type !== scope.campaignType) return false;
  if (scope.campaign && row.campaign_type !== scope.campaign) return false;
  return true;
}
