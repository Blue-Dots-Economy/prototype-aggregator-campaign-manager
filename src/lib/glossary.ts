// What every number on the dashboard means and where it comes from, in one place.
// Cards and table headers look terms up by id, so a definition is written once and reads the
// same on every page. src/lib/glossary.test.ts fails when an entry is incomplete.

export type Source =
  | "raya" // Raya call platform, copied into raya_calls / raya_call_details every 15 min
  | "snapshot" // program sheet snapshot (campaign rows synced from the program's Google Sheets)
  | "mastersheet" // Blue Dots master data (seekers, providers, coordinators)
  | "app"; // written by this dashboard (launches, reviews, plans)

export const SOURCE_LABEL: Record<Source, string> = {
  raya: "Raya calls",
  snapshot: "Program sheet snapshot",
  mastersheet: "Blue Dots master data",
  app: "This dashboard",
};

export type Term = {
  id: string;
  /** Short label shown on the card or column. */
  label: string;
  /** One plain line under the number: what it counts. */
  meaning: string;
  /** Where it comes from. */
  source: Source;
  /** Full definition shown behind (i): how it is counted. */
  definition: string;
  /** For rates: numerator over denominator, in words. */
  formula?: string;
  /** What is left out. */
  excludes?: string;
  /** Page group for the glossary page. */
  area: string;
};

export const TERMS: readonly Term[] = [
  // ── Campaign overview and campaign pages (program sheet snapshot) ──
  {
    id: "kkb-calls-made", area: "Campaign calls (KKB)", label: "Calls made", source: "snapshot",
    meaning: "Calls that were actually dialled in the selected filters.",
    definition: "Rows in the KKB call sheet whose outcome is not \"pending\" and does not start with \"not dialled\". Test calls are removed when the sheet is synced.",
    excludes: "Uploaded contacts that were never dialled (shown separately as \"not dialled\").",
  },
  {
    id: "kkb-picked-up", area: "Campaign calls (KKB)", label: "Picked up", source: "snapshot",
    meaning: "Dialled calls the person answered.",
    definition: "Rows where the sheet's call_answered flag is true. In the Unique seekers view, different phone numbers with at least one answered call.",
  },
  {
    id: "kkb-engaged", area: "Campaign calls (KKB)", label: "Engaged", source: "snapshot",
    meaning: "Answered calls where the bot marked the person as taking part.",
    definition: "Rows where both call_answered and call_engaged are true. The engaged flag is written by the voice bot; this dashboard does not recount conversation turns. In people views, different phone numbers with at least one such call.",
  },
  {
    id: "kkb-jobs-shown", area: "Campaign calls (KKB)", label: "Jobs shown", source: "snapshot",
    meaning: "Engaged calls where the bot presented at least one job.",
    definition: "Rows that are answered and engaged and whose jobs_shown value is yes/true/1. In people views, different phone numbers with at least one such call.",
  },
  {
    id: "kkb-high-intent", area: "Campaign calls (KKB)", label: "High-intent calls", source: "snapshot",
    meaning: "Answered calls with an intent score of 5 or more (out of 10).",
    definition: "Rows that are answered and have intent_score ≥ 5. A missing score is stored as 0, so it never counts as high intent. This counts calls, not people: one person called twice can count twice.",
  },
  {
    id: "kkb-high-intent-seekers", area: "Campaign calls (KKB)", label: "High-intent seekers", source: "snapshot",
    meaning: "People with at least one answered call scored 5 or more (out of 10).",
    definition: "Different phone numbers with at least one answered call whose intent_score is 5 or more. Someone called twice counts once, so this is at most the number of high-intent calls.",
  },
  {
    id: "kkb-applications", area: "Campaign calls (KKB)", label: "Applications", source: "snapshot",
    meaning: "Answered calls with an application attempt, submitted or blocked.",
    definition: "Answered rows where applied_to_job is true, or jobs_applied is filled (submitted), or jobs_failed_to_apply is filled (blocked: the bot tried but the application failed). Submitted and blocked calls are shown separately under the number. In people views, different phone numbers with at least one such call.",
  },
  {
    id: "pickup-rate", area: "Campaign calls (KKB and DKB)", label: "Pickup rate", source: "snapshot",
    meaning: "Share of dialled calls that were answered.",
    definition: "Answered calls divided by dialled calls (KKB) or by all calls in the sheet (DKB, which has no not-dialled rows).",
    formula: "Answered ÷ calls made",
  },
  {
    id: "productive-conversations", area: "Campaign calls (KKB and DKB)", label: "Productive conversations", source: "snapshot",
    meaning: "Share of calls answered and lasting more than 30 seconds.",
    definition: "Answered calls longer than 30 seconds divided by calls made.",
    formula: "Answered and > 30 s ÷ calls made",
  },
  {
    id: "kkb-application-rate", area: "Campaign calls (KKB)", label: "Application rate", source: "snapshot",
    meaning: "Share of people who answered that applied to a job.",
    definition: "Different phone numbers with applied_to_job true, divided by different phone numbers with an answered call. Counts people, not calls, and only submitted applications (not blocked attempts).",
    formula: "People who applied ÷ people who answered",
  },
  {
    id: "call-outcomes", area: "Campaign calls (KKB and DKB)", label: "Call outcomes", source: "snapshot",
    meaning: "How every row in the batch ended, as the sheet records it.",
    definition: "Rows grouped by their call_outcome value (blank shows as Unknown). Completed means the call ended normally, not that a person was counted as answering, so on KKB it is higher than Answered. Percentages are of all rows, including not-dialled ones.",
  },
  {
    id: "north-star", area: "Campaign calls (KKB)", label: "North Star rates", source: "snapshot",
    meaning: "Conversion between funnel stages, against team targets.",
    definition: "Pickup → Application = applications ÷ answered calls. High-intent → Application = applications ÷ high-intent calls. Pickup → High-intent = high-intent calls ÷ answered calls. Jobs shown → Application = applications ÷ jobs-shown calls. All applications are in each numerator, not only those from the earlier stage, so a rate can exceed 100%. Targets are shared across the team.",
  },
  {
    id: "north-star-trend", area: "Campaign calls (KKB)", label: "North Star over time", source: "snapshot",
    meaning: "The North Star rates for each campaign day.",
    definition: "One point per call date (all campaign types and languages on that date together). Per day: applied calls ÷ answered calls, applied calls ÷ calls with intent ≥ 5, and intent ≥ 5 calls ÷ answered calls. The pooled figure adds all numerators and all denominators across the days shown.",
  },
  {
    id: "intent-distribution", area: "Campaign calls (KKB and DKB)", label: "Intent score distribution", source: "snapshot",
    meaning: "Calls by the intent score the bot gave (0–10).",
    definition: "Every call in the filters with a score, grouped into bands. KKB leaves out calls with no score; DKB shows them in band 0 because a missing score is stored as 0. It is not limited to engaged calls.",
  },
  {
    id: "region-split", area: "Campaign calls (KKB and DKB)", label: "Region split", source: "snapshot",
    meaning: "Calls by campaign city.",
    definition: "Rows grouped by the sheet's city_campaign: Hubli-Dharwad shows as KA, Ghaziabad as GZB, blank as Unknown. Unlike the state filter, it does not use the call language.",
  },
  {
    id: "drop-analysis", area: "Campaign calls (KKB and DKB)", label: "Drop analysis", source: "snapshot",
    meaning: "Where answered calls that did not convert ended, and the reason the bot gave.",
    definition: "Answered calls without an application (KKB) or without a new job posted (DKB), placed in the furthest conversation phase they reached, and grouped by keyword matching on the bot's drop reason. Blank reasons show as Not captured.",
  },
  {
    id: "dkb-providers-called", area: "Campaign calls (DKB)", label: "Providers called", source: "snapshot",
    meaning: "Different job providers called in the selected filters.",
    definition: "Different phone numbers in the DKB call sheet. The Openings view adds the first number in each provider's reported vacancies; the Calls view counts rows.",
  },
  {
    id: "dkb-active-hiring", area: "Campaign calls (DKB)", label: "Actively hiring", source: "snapshot",
    meaning: "Providers who told the bot they have an active job.",
    definition: "Different phone numbers with at least one call where job_status is active. Openings for them are summed from reported vacancies, so a provider called twice can be counted twice. These are what providers told the bot, not Blue Dots listings.",
  },
  {
    id: "dkb-new-jobs", area: "Campaign calls (DKB)", label: "Providers who posted new jobs", source: "snapshot",
    meaning: "Providers who posted a new listing during the call.",
    definition: "Different phone numbers with new_job_posted = yes. New openings add the vacancies recorded on those calls, up to 500 each.",
  },
  {
    id: "dkb-high-intent", area: "Campaign calls (DKB)", label: "High-intent calls", source: "snapshot",
    meaning: "Provider calls with an intent score of 5 or more.",
    definition: "Calls (not providers) with intent_score ≥ 5, added up per campaign day. Calls with no date are left out.",
  },
  {
    id: "avg-call-duration", area: "Campaign calls (KKB and DKB)", label: "Avg call duration", source: "snapshot",
    meaning: "Average length of answered calls.",
    definition: "Mean call_duration_seconds over answered calls. Answered calls with no recorded duration are stored as 0 and pull the average down.",
  },
  {
    id: "campaign-success", area: "Campaign detail", label: "Is this campaign successful?", source: "snapshot",
    meaning: "A yes/no check against the previous campaign and the region.",
    definition: "KKB score = 0.5 × applications/answered + 0.2 × high-intent/answered + 0.2 × engaged/answered + 0.1 × answered/calls. It passes when the application rate is at least the region's with 10+ applications, and the score beats the previous campaign in the same language and region or the region itself (the region alone when there is no earlier campaign). The region figure covers all its campaigns, all dates, and includes this campaign.",
  },
  {
    id: "campaign-verdict", area: "Campaign detail", label: "What worked / what didn't", source: "snapshot",
    meaning: "Metrics at least 15% better or worse than the region across all its campaigns.",
    definition: "Each rate is compared with the region's pooled rate over all dates. The ± chip is the relative difference (e.g. 20% vs 25% is -20%), not percentage points. Up to three items each side.",
  },
  {
    id: "region-baseline", area: "Campaign detail", label: "Compared to region average", source: "snapshot",
    meaning: "Arrows on the campaign cards compare with the region's all-time totals.",
    definition: "The baseline is every call in the region with no date limit. For count cards (calls, high-intent calls) this compares one campaign with all campaigns, so the arrow is not a like-for-like change.",
  },
  {
    id: "completed-calls", area: "Campaigns list", label: "Rows uploaded", source: "snapshot",
    meaning: "Every row for this campaign day in the sheet, dialled or not.",
    definition: "Rows for the campaign type and date with the channel filter. Includes not-dialled rows, so it can be higher than Calls made on the campaign page.",
  },
  {
    id: "completed-answered", area: "Campaigns list", label: "Answered of rows", source: "snapshot",
    meaning: "Share of the campaign's rows that were answered.",
    definition: "Rows with call_answered true divided by all rows, including not-dialled rows.",
    formula: "Answered rows ÷ all rows",
  },
  {
    id: "completed-converted", area: "Campaigns list", label: "Converted", source: "snapshot",
    meaning: "KKB: calls with an application. DKB: providers actively hiring.",
    definition: "KKB counts calls where applied_to_job is true or jobs_applied is filled (calls, not people). DKB counts different phone numbers whose job_status is active.",
  },
  // ── Raya mirror (Results, batch pages, Bot Doctor, Autopilot) ──
  {
    id: "concurrency", area: "Raya calls", label: "Concurrency", source: "raya",
    meaning: "Calling lines in use right now across all bots, out of the account cap.",
    definition: "The sum of the concurrency setting of every Raya batch that is running, scheduled, queued, pending, processing, started or live, for every registered bot. Scheduled batches count even before they dial. The cap is set in this browser (default 20). Red means at or over the cap, or the check failed.",
  },
  // ── Review ──
  {
    id: "review-total", area: "Call review", label: "Calls to review", source: "snapshot",
    meaning: "Calls in this program that were answered or attempted.",
    definition: "All sheet rows for the program except those whose outcome is unanswered, no answer, pending, failure, not dialled or dialing. It does not check that a recording exists. It follows the filters below, except the Pending/Reviewed tab and the Call ID search.",
  },
  {
    id: "review-reviewed", area: "Call review", label: "Reviewed", source: "app",
    meaning: "Calls with at least one review.",
    definition: "Calls in Calls to review with one or more reviewer entries in this dashboard. Pending = Calls to review minus Reviewed.",
  },
  // ── Ecosystem ──
  {
    id: "eco-openings", area: "Ecosystem", label: "Job openings", source: "mastersheet",
    meaning: "Open positions across roles in the district.",
    definition: "The current openings added up over open jobs (a blank status counts as open) in the district's open-roles sheet, read live.",
  },
  {
    id: "eco-applications", area: "Ecosystem", label: "Total applications", source: "mastersheet",
    meaning: "Applications from seekers who live in the district.",
    definition: "Rows in the job-application sheet whose seeker's district matches. The supply-demand table below uses each job's own applications column instead, so the two can differ.",
  },
  {
    id: "eco-gap", area: "Ecosystem", label: "Gap", source: "mastersheet",
    meaning: "Openings minus applications for a role or area.",
    definition: "Openings minus the per-job applications column, added up over the group. More than 4 = supply gap; 2–4 borderline; 1 balanced; 0 or less = good supply.",
  },
  // ── Added after the page pass ──
  {
    id: "dkb-total-calls", area: "Campaign calls (DKB)", label: "Total calls", source: "snapshot",
    meaning: "Every call row in the DKB sheet for the selected filters.",
    definition: "All rows in the DKB call sheet. DKB has no not-dialled rows, so this equals calls made.",
  },
  {
    id: "dkb-answered", area: "Campaign calls (DKB)", label: "Answered", source: "snapshot",
    meaning: "DKB calls the provider answered.",
    definition: "Rows whose call_status starts with answered or is completed. Unanswered = total calls minus answered.",
  },
  {
    id: "dkb-active-openings", area: "Campaign calls (DKB)", label: "Active openings", source: "snapshot",
    meaning: "Vacancies providers said are open, on calls marked active.",
    definition: "The vacancies recorded on the call, added up over calls whose job_status is active. A provider called twice can be counted twice. This is what providers told the bot, not Blue Dots listings.",
  },
  {
    id: "dkb-new-openings", area: "Campaign calls (DKB)", label: "New openings", source: "snapshot",
    meaning: "Vacancies on new listings posted during the calls.",
    definition: "The vacancies recorded on the call (up to 500 each), added up over calls with new_job_posted = yes.",
  },
  {
    id: "dkb-phases", area: "Campaign calls (DKB)", label: "Phases reached", source: "snapshot",
    meaning: "Calls by how deep the conversation got (phase 1 to 4).",
    definition: "Rows grouped by the bot's phases_reached value. Rows with no phase are left out.",
  },
  {
    id: "dkb-job-status", area: "Campaign calls (DKB)", label: "Job status", source: "snapshot",
    meaning: "Calls grouped by the job status the provider confirmed.",
    definition: "Rows grouped by job_status (blank shows as Unknown). Counts calls, so a provider called twice appears twice.",
  },
  {
    id: "daily-performance", area: "Campaign calls (KKB and DKB)", label: "Performance by day", source: "snapshot",
    meaning: "Answered, engaged and converted calls per campaign day.",
    definition: "KKB: per call date, answered rows, engaged rows and applied rows each divided by all rows that day (not-dialled rows included). DKB: per call date, calls, answered calls and calls where a new job was posted.",
  },
  {
    id: "funnel-steps", area: "Campaign calls (KKB and DKB)", label: "Funnel step drop", source: "snapshot",
    meaning: "How many were lost between one stage and the next.",
    definition: "1 minus (next stage ÷ this stage). In the mixed Calls → Seekers view, Picked up is in calls and later stages are in people, so that one step compares people with calls; use Total calls or Unique seekers for a like-for-like drop.",
  },
  {
    id: "review-pending", area: "Call review", label: "Pending", source: "app",
    meaning: "Calls to review that nobody has reviewed yet.",
    definition: "Calls to review minus Reviewed.",
  },
  {
    id: "eco-providers", area: "Ecosystem", label: "Total job providers", source: "mastersheet",
    meaning: "Different companies posting open jobs in the district.",
    definition: "Different posted_by names among open jobs. A blank name counts as one provider.",
  },
  {
    id: "eco-seekers", area: "Ecosystem", label: "Job seekers", source: "mastersheet",
    meaning: "Seeker profiles registered in the district.",
    definition: "Different profile ids whose district matches. Same number as Total profiles on the Seekers tab.",
  },
  {
    id: "eco-accounts", area: "Ecosystem", label: "Total accounts", source: "mastersheet",
    meaning: "Different user accounts behind those profiles.",
    definition: "Different user ids among seeker profiles in the district. One account can have several profiles.",
  },
  {
    id: "eco-orgs", area: "Ecosystem", label: "Total orgs", source: "mastersheet",
    meaning: "Different institutions the seekers belong to.",
    definition: "Different organisation names among seeker profiles in the district.",
  },
  {
    id: "eco-fit", area: "Ecosystem", label: "Partial Fit / Right Fit", source: "mastersheet",
    meaning: "Seekers who partly or fully match the role.",
    definition: "The largest fit pool of any job in the group, not a sum: grouping takes the biggest single job's pool.",
  },
  {
    id: "completed-engaged", area: "Campaigns list", label: "Engaged", source: "snapshot",
    meaning: "Answered calls that became a conversation, for this campaign day.",
    definition: "KKB: rows where both call_answered and call_engaged are true. DKB: answered calls of 30 seconds or more. A count of calls.",
  },
  {
    id: "batch-settings", area: "Raya calls", label: "Batch settings", source: "raya",
    meaning: "This batch's own calling lines, retries and schedule.",
    definition: "Concurrency = lines this batch may use at once. Max retries = extra attempts per contact. Retry after = hours before a retry. Set at launch in Raya.",
  },
];

const BY_ID = new Map(TERMS.map((t) => [t.id, t]));

export function termOf(id: string): Term | undefined {
  return BY_ID.get(id);
}
