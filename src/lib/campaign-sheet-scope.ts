import type { CallRow } from "@/programs/data";
export interface SheetReadScope { cityCampaign?: string; dateFrom?: string; dateTo?: string | null; state?: string; campaignType?: string; campaign?: string | null }
/** Apply the verified campaign scope before returning any sheet row or detail. */
export function withinSheetScope(row: CallRow, scope: SheetReadScope): boolean {
  if (scope.cityCampaign && row.city_campaign !== scope.cityCampaign) return false;
  if (scope.dateFrom && (!row.campaign_date || row.campaign_date < scope.dateFrom)) return false;
  if (scope.dateTo && (!row.campaign_date || row.campaign_date > scope.dateTo)) return false;
  if (scope.state && scope.state !== "all") {
    const city = scope.state === "KA" ? "Hubli-Dharwad" : scope.state === "GZB" ? "Ghaziabad" : null;
    if (!city || row.city_campaign !== city) return false;
  }
  if (scope.campaignType && scope.campaignType !== "all" && row.campaign_type !== scope.campaignType) return false;
  if (scope.campaign && row.campaign_type !== scope.campaign) return false;
  return true;
}
