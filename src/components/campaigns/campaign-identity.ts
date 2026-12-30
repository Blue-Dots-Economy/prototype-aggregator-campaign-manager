// A campaign-list entry is one campaign type, on one day, in one region: GZB and KA can run the same
// type on the same day, so type + date alone does not name one entry.
export interface CampaignIdentity {
  campaignType: string;
  campaignDate: string | null;
  region: string | null;
}

export const campaignKey = (c: CampaignIdentity) => `${c.campaignType}|${c.campaignDate ?? ""}|${c.region ?? ""}`;

/** The ?region= value for a detail link: only a single-region entry has one. */
export const regionSearch = (region: string | null | undefined) =>
  region === "GZB" || region === "KA" ? region : undefined;

/** The entry a /campaigns/$campaign?date=&region= link means. Links without a region (older links)
 *  get the first match, as before. A date that matches nothing finds nothing. */
export function findListedCampaign<T extends CampaignIdentity>(
  sorted: T[],
  campaignType: string,
  date?: string,
  region?: string,
): T | undefined {
  const matches = sorted.filter((c) => c.campaignType === campaignType && (!date || c.campaignDate === date));
  const regional = region ? matches.filter((c) => c.region === region) : matches;
  const candidates = regional.length ? regional : matches;
  return (!date ? candidates.find((c) => c.campaignDate == null) : undefined) ?? candidates[0];
}
