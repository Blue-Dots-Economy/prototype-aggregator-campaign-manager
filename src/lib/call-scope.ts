// Shared call_rows filters for Calls, Review and Bot Doctor, so the three pages count the same calls.

/** campaign_date is text and may carry a time ("2026-12-17 10:00"), so the end bound is "before the next day". */
export const nextDay = (d: string) => new Date(Date.parse(d + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10);

/** Ghaziabad outside the cutover project: city Ghaziabad or Samadhan, or a Hindi call (PostgREST `or` filter). */
export const GZB_CALLS_OR = "city_campaign.eq.Ghaziabad,city_campaign.eq.Samadhan,language.ilike.hindi";
