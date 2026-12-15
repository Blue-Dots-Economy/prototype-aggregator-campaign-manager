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
    definition: "Rows where both call_answered and call_engaged are true. The engaged flag is written by the voice bot; this dashboard does not recount conversation turns.",
  },
  {
    id: "kkb-jobs-shown", area: "Campaign calls (KKB)", label: "Jobs shown", source: "snapshot",
    meaning: "Engaged calls where the bot presented at least one job.",
    definition: "Rows that are answered and engaged and whose jobs_shown value is yes/true/1.",
  },
  {
    id: "kkb-high-intent", area: "Campaign calls (KKB)", label: "High-intent calls", source: "snapshot",
    meaning: "Answered calls with an intent score of 5 or more (out of 10).",
    definition: "Rows that are answered and have intent_score ≥ 5. A missing score is stored as 0, so it never counts as high intent. This counts calls, not people: one person called twice can count twice.",
  },
  {
    id: "kkb-applications", area: "Campaign calls (KKB)", label: "Applications", source: "snapshot",
    meaning: "Answered calls with an application attempt, submitted or blocked.",
    definition: "Answered rows where applied_to_job is true, or jobs_applied is filled (submitted), or jobs_failed_to_apply is filled (blocked: the bot tried but the application failed). Submitted and blocked are shown separately under the number.",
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
    definition: "Answered calls longer than 30 seconds divided by calls made. The small trend line beside it shows a different daily measure: engaged calls as a share of all rows that day.",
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
    definition: "Rows grouped by their call_outcome value (blank shows as Unknown). Percentages are of all rows, including not-dialled ones.",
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
    id: "dkb-new-jobs", area: "Campaign calls (DKB)", label: "New jobs posted", source: "snapshot",
    meaning: "Providers who posted a new listing during the call.",
    definition: "Different phone numbers with new_job_posted = yes. New openings add every number up to 500 found in new_job_vacancies on those calls.",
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
    definition: "KKB score = 0.5 × applications/answered + 0.2 × high-intent/answered + 0.2 × engaged/answered + 0.1 × answered/calls. It passes when the score beats the previous campaign in the same language, beats the region on the same date, and the application rate is at least the region's with 10+ applications. The region figure includes this campaign.",
  },
  {
    id: "campaign-verdict", area: "Campaign detail", label: "What worked / what didn't", source: "snapshot",
    meaning: "Metrics at least 15% better or worse than the region on the same date.",
    definition: "Each rate is compared with the region's pooled rate for the same date. The ± chip is the relative difference (e.g. 20% vs 25% is -20%), not percentage points. Up to three items each side.",
  },
  {
    id: "region-baseline", area: "Campaign detail", label: "Compared to region average", source: "snapshot",
    meaning: "Arrows on the campaign cards compare with the region's all-time totals.",
    definition: "The baseline is every call in the region with no date limit. For count cards (calls, high-intent calls) this compares one campaign with all campaigns, so the arrow is not a like-for-like change.",
  },
  {
    id: "completed-calls", area: "Campaigns list", label: "Calls", source: "snapshot",
    meaning: "Every row for this campaign day in the sheet, dialled or not.",
    definition: "Rows for the campaign type and date with the channel filter. Includes not-dialled rows, so it can be higher than Calls made on the campaign page.",
  },
  {
    id: "completed-answered", area: "Campaigns list", label: "Answered", source: "snapshot",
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
    id: "raya-calls", area: "Raya calls", label: "Calls", source: "raya",
    meaning: "Every call attempt in view, answered or not.",
    definition: "Calls copied from Raya for the selected bots and dates (IST). Test calls are left out. Inbound calls are included.",
  },
  {
    id: "connect-rate", area: "Raya calls", label: "Connect rate", source: "raya",
    meaning: "Share of outbound calls that connected.",
    definition: "Outbound calls Raya marked completed divided by outbound calls. Completed includes calls that reached voicemail. Inbound calls are left out of both sides.",
    formula: "Outbound completed ÷ outbound calls",
  },
  {
    id: "engaged-rate", area: "Raya calls", label: "Engaged rate", source: "raya",
    meaning: "Share of calls where the bot recorded the person took part.",
    definition: "Calls whose bot output says engaged, divided by calls where the bot reported engagement at all. Bots that never report it are left out of the base, so a missing value is not counted as 0%.",
    formula: "Engaged ÷ calls reporting engagement",
  },
  {
    id: "raya-applied", area: "Raya calls", label: "Applied", source: "raya",
    meaning: "Calls where the bot recorded an application.",
    definition: "Calls whose bot output has applied_to_job true. Counts calls, not people. The percentage is of calls where the bot reports applications.",
  },
  {
    id: "conversion-rate", area: "Raya calls", label: "Conversion rate", source: "raya",
    meaning: "Share of people called by job-seeker bots who applied.",
    definition: "Different phone numbers with an application on any call, divided by different phone numbers called by KKB bots. A person called three times counts once.",
    formula: "People who applied ÷ KKB people called",
  },
  {
    id: "location-captured", area: "Raya calls", label: "Location captured", source: "raya",
    meaning: "Share of answered calls where the bot got the person's location.",
    definition: "Connected calls where the bot captured a pincode, area or landmark, divided by connected calls where it recorded the location question. Only whether it was captured is stored, never the place.",
  },
  {
    id: "people-reached", area: "Raya calls", label: "People reached", source: "raya",
    meaning: "Different people with at least one connected call.",
    definition: "People are counted by phone number (last 10 digits); a call with no phone counts as its own person. Connected includes inbound calls and voicemail.",
  },
  {
    id: "why-calls-ended", area: "Raya calls", label: "Why calls ended", source: "raya",
    meaning: "The most common reasons the bot gave for a call ending.",
    definition: "Top 10 normalised drop reasons over all calls in view. Blank, n/a and unknown reasons are left out. Shares are of all recorded reasons, not only the top 10.",
  },
  {
    id: "end-stage", area: "Raya calls", label: "How far answered calls got", source: "raya",
    meaning: "Connected calls by the last stage reached in the transcript.",
    definition: "Read from the transcript: voicemail, no words after hello, opening only, short talk (under 60 s) or talk (60 s or more). Calls whose transcript is not read yet are left out of the shares.",
  },
  {
    id: "concurrency", area: "Raya calls", label: "Concurrency", source: "raya",
    meaning: "Calling lines in use right now across all bots, out of the account cap.",
    definition: "The sum of the concurrency setting of every Raya batch that is running, scheduled, queued, pending, processing, started or live, for every registered bot. Scheduled batches count even before they dial. The cap is set in this browser (default 20). Red means at or over the cap, or the check failed.",
  },
  // ── Bot Doctor ──
  {
    id: "bd-apps-per-100", area: "Bot Doctor", label: "Applications per 100 calls", source: "raya",
    meaning: "Applications per 100 answered calls that report applications, last 14 days.",
    definition: "Applications across non-test outbound calls in the 14 days before today, per 100 connected calls where the bot reports applications. Fixed window: the period toggle does not change it. Retired bots are included.",
  },
  {
    id: "bd-said-nothing", area: "Bot Doctor", label: "Said nothing after hello", source: "raya",
    meaning: "Answered calls where the person never spoke, last 30 days.",
    definition: "Connected calls whose transcript ends at no words, divided by connected calls with a known talk stage (voicemail and unread left out). Fixed 30-day window ending yesterday. In the bot table the same name uses all answered calls as the base.",
  },
  {
    id: "bd-never-answering", area: "Bot Doctor", label: "Calls to never-answering numbers", source: "raya",
    meaning: "Calls spent on numbers that never answer, last 30 days.",
    definition: "Calls in the last 30 days to numbers dialled on 5 or more different days with no connected call, divided by all calls in those 30 days.",
  },
  {
    id: "bd-campaign-days", area: "Bot Doctor", label: "Campaign days", source: "raya",
    meaning: "Days in the last 14 with at least 500 outbound calls.",
    definition: "Days before today with 500 or more non-test outbound calls across all bots together.",
  },
  {
    id: "bd-issue-calls", area: "Bot Doctor", label: "Calls (issue)", source: "raya",
    meaning: "Calls showing this issue, out of the calls checked.",
    definition: "Rule issues: calls with the finding ÷ scanned calls of that bot in the period. Pattern issues: matching calls ÷ that bot's calls with steps. Shift issues: the latest single day with 40+ calls.",
  },
  // ── Autopilot ──
  {
    id: "ap-people", area: "Autopilot", label: "People on tonight's lists", source: "app",
    meaning: "Contacts selected for tonight's draft calling lists.",
    definition: "The sum of people across the city's calling lists. Lists are built by Autopilot from contact statuses refreshed after each Raya sync; approval re-checks everyone before launch.",
  },
  {
    id: "ap-lines", area: "Autopilot", label: "Lines", source: "app",
    meaning: "Calling lines the draft lists would use.",
    definition: "The sum of each list's concurrency. Free lines = 20 minus lines used by active batches in the Raya copy.",
  },
  {
    id: "ap-approve", area: "Autopilot", label: "Approve and schedule", source: "app",
    meaning: "Confirm a finished draft and send its eligible calling lists to Raya.",
    definition: "Only Ghaziabad plans can be approved; Hubli-Dharwad campaigns run on another platform. An active admin or JFC types the exact Ghaziabad city and day, then one atomic approval wins before 20:00 IST. Lists start at 17:00 IST, or immediately from two minutes before that time. Each list can fail independently and is never retried automatically.",
  },
  {
    id: "ap-recheck", area: "Autopilot", label: "Re-check", source: "app",
    meaning: "The final safety check applied to every person at approval.",
    definition: "Removes people who are no longer callable, callbacks not yet due, people already called that day, anyone in another pending or running campaign, do-not-call entries and duplicates on an earlier list of the same plan. The preview and real launch both run this check; the real launch runs it again after claiming the plan.",
  },
  {
    id: "ap-cut-for-time", area: "Autopilot", label: "Cut for time", source: "app",
    meaning: "People left off a list because approval happened after calling started.",
    definition: "After 17:00 IST, each list keeps its build-order prefix up to (21:00 minus approval time) divided by four hours. Before 17:00 nothing is cut; after 21:00 nobody is kept. A list reduced to zero people is skipped.",
  },
  {
    id: "ap-last-night", area: "Autopilot", label: "Last night's result", source: "raya",
    meaning: "Outbound calls on the day before the selected day.",
    definition: "Calls = every non-test outbound call. Connected = calls Raya marked completed. People = different numbers dialled (not people reached).",
  },
  // ── Data & sync ──
  {
    id: "data-calls-stored", area: "Data & sync", label: "Calls stored", source: "raya",
    meaning: "Every Raya call copied into this dashboard.",
    definition: "All rows in the Raya call copy, including test and inbound calls and calls by retired bots.",
  },
  {
    id: "data-missing-details", area: "Data & sync", label: "Missing call details", source: "raya",
    meaning: "Connected calls whose transcript and outputs are not copied yet.",
    definition: "Connected calls with no detail row. Includes calls whose detail fetch has failed for good.",
  },
  {
    id: "data-gap", area: "Data & sync", label: "Gap", source: "raya",
    meaning: "Calls Raya reports for a bot that are not copied yet.",
    definition: "Raya's total for the bot at the last pass minus calls stored here. Shown as 0 when stored is higher.",
  },
  // ── My Bluedots ──
  {
    id: "mb-msmes", area: "My Bluedots", label: "Unique MSMEs", source: "mastersheet",
    meaning: "Job providers brought in by coordinators in this scope and period.",
    definition: "Provider accounts attributed to coordinators in scope, counted by the Blue Dots pipeline for the selected period.",
  },
  {
    id: "mb-listings", area: "My Bluedots", label: "Unique job listings", source: "mastersheet",
    meaning: "Live job postings created in the period by these providers.",
    definition: "Postings with status live, created in the selected period by providers onboarded by a coordinator in scope. Providers with no coordinator are left out.",
  },
  {
    id: "mb-vacancies", area: "My Bluedots", label: "Total vacancies", source: "mastersheet",
    meaning: "Sum of positions on those live postings.",
    definition: "The positions field added up over the live postings counted in Unique job listings. One listing can have many vacancies; a blank is counted as 0.",
  },
  {
    id: "mb-seekers", area: "My Bluedots", label: "Total seekers", source: "mastersheet",
    meaning: "Job seekers who joined in this scope and period.",
    definition: "Seekers attributed to coordinators in scope, filtered by join period and source, as counted by the Blue Dots pipeline.",
  },
  {
    id: "mb-apply-rate", area: "My Bluedots", label: "Apply rate", source: "mastersheet",
    meaning: "Share of seekers with at least one application.",
    definition: "Seekers with one or more applications divided by all seekers in scope.",
    formula: "Seekers who applied ÷ seekers",
  },
  {
    id: "mb-brought", area: "My Bluedots", label: "Brought", source: "mastersheet",
    meaning: "Everyone who ever registered through this QR link.",
    definition: "Seekers and providers who signed up through the link, all time. It ignores the period and source filters.",
  },
  // ── Review ──
  {
    id: "review-total", area: "Call review", label: "Calls to review", source: "snapshot",
    meaning: "Calls in this program that were answered or attempted.",
    definition: "All sheet rows for the program except those whose outcome is unanswered, no answer, pending, failure, not dialled or dialing. It does not check that a recording exists, and it ignores the filters below.",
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
    definition: "The first number in num_vacancies_input, added up over calls whose job_status is active. A provider called twice can be counted twice. This is what providers told the bot, not Blue Dots listings.",
  },
  {
    id: "dkb-new-openings", area: "Campaign calls (DKB)", label: "New openings", source: "snapshot",
    meaning: "Vacancies on new listings posted during the calls.",
    definition: "Every number up to 500 found in new_job_vacancies, added up over calls with new_job_posted = yes.",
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
    id: "bd-answered", area: "Bot Doctor", label: "Answered", source: "raya",
    meaning: "Answered outbound calls per bot in the selected period.",
    definition: "Non-test outbound calls Raya marked completed (voicemail included), per bot. Retired bots are left out of this table.",
  },
  {
    id: "bd-main-result", area: "Bot Doctor", label: "Main result", source: "raya",
    meaning: "The bot's main outcome: applied, or engaged for bots that never report applications.",
    definition: "Answered calls with the outcome ÷ answered calls where the bot reports it.",
  },
  {
    id: "bd-open-high", area: "Bot Doctor", label: "Open High", source: "app",
    meaning: "High-priority issues for this bot that are not closed.",
    definition: "Issues in the period with priority High and status other than Closed or Expected. High = at least 5% of calls with 10+ calls, or a consent, internal-text or success-after-failure problem; hang-ups at 20%+.",
  },
  {
    id: "bd-real-changes", area: "Bot Doctor", label: "Real changes", source: "raya",
    meaning: "Measures that jumped or dropped against the bot's own last 30 days.",
    definition: "Issues whose change is Jumped or Dropped: at least 3 standard deviations and 5 points away from the previous 30 days.",
  },
  {
    id: "bd-change", area: "Bot Doctor", label: "Change", source: "raya",
    meaning: "How the issue moved: New, Jumped, Dropped, Steady or Cleared.",
    definition: "New = first seen in the period. Jumped/Dropped = 3+ standard deviations and 5+ points from the previous 30 days. Cleared = closed, or the latest value is 0. Otherwise Steady.",
  },
  {
    id: "bd-outcomes", area: "Bot Doctor", label: "Answered calls by outcome", source: "raya",
    meaning: "How answered calls ended, read from transcripts.",
    definition: "Answered calls grouped by outcome; shares are of answered calls. No transcript yet means the call has not been read.",
  },
  {
    id: "bd-leave-time", area: "Bot Doctor", label: "Where people leave", source: "raya",
    meaning: "Roughly when in the call people hung up.",
    definition: "Every scanned call, including successful ones, placed by the share of bot lines it reached times the call length. An estimate, not an exact second.",
  },
  {
    id: "bd-step-sequences", area: "Bot Doctor", label: "Step sequences", source: "raya",
    meaning: "Calls grouped by the order of tools the bot used.",
    definition: "Repeated steps are collapsed. Success = applied (or engaged where applied is not reported) over calls where it is known. Left early = ended at no words, opening, or talked under a minute.",
  },
  {
    id: "bd-campaign-people", area: "Bot Doctor", label: "People", source: "raya",
    meaning: "Different people in the campaign; Picked up and Stayed 90 s+ also count people.",
    definition: "Different phone numbers (or call ids when no phone) in the batch, non-test. Picked up = people with a connected call. Stayed 90 s+ = people with a connected call of 90 seconds or more. Engaged calls and Applied calls count calls.",
  },
  {
    id: "ap-lists", area: "Autopilot", label: "Lists", source: "app",
    meaning: "Draft calling lists for the city, one per bot.",
    definition: "All plan items for the city, including lists that ended up with 0 people.",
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
    id: "mb-live", area: "My Bluedots", label: "Live", source: "mastersheet",
    meaning: "Seekers with at least one published profile.",
    definition: "Seekers in scope with one or more live profiles. Draft = seekers with only draft profiles; the rest are paused, retired or have no eligible profile.",
  },
  {
    id: "mb-applied", area: "My Bluedots", label: "Applied", source: "mastersheet",
    meaning: "Seekers with at least one application.",
    definition: "Seekers in scope with one or more job applications, all time within the scope.",
  },
  {
    id: "mb-provider-status", area: "My Bluedots", label: "New / Active / Inactive", source: "mastersheet",
    meaning: "Providers by status: new this week, posting, or not posting.",
    definition: "New = joined in the 7 days before today (whatever period is selected). Active = not new and has a live posting. Inactive = the rest.",
  },
  {
    id: "mb-field-completion", area: "My Bluedots", label: "Field completion", source: "mastersheet",
    meaning: "Share of profiles or postings with each field filled.",
    definition: "Filled ÷ profiles (or postings) counted. Location counts only a real map pin; role counts only a specific role (not \"any\").",
  },
  {
    id: "completed-engaged", area: "Campaigns list", label: "Engaged", source: "snapshot",
    meaning: "Answered calls the bot marked as engaged, for this campaign day.",
    definition: "Rows where both call_answered and call_engaged are true. A count of calls.",
  },
  {
    id: "raya-avg-talk", area: "Raya calls", label: "Avg talk time", source: "raya",
    meaning: "Average length of connected calls.",
    definition: "Mean duration of calls Raya marked completed, inbound included.",
  },
  {
    id: "raya-people-called", area: "Raya calls", label: "People called", source: "raya",
    meaning: "Different people dialled.",
    definition: "Different phone numbers (last 10 digits). On Results' headline a call with no phone is left out; in campaign tables it counts as its own person.",
  },
  {
    id: "stayed-90", area: "Raya calls", label: "Stayed 90 s+", source: "raya",
    meaning: "People with a connected call of 90 seconds or more.",
    definition: "Different people whose longest connected call lasted at least 90 seconds.",
  },
  {
    id: "raya-main-result", area: "Raya calls", label: "Main result", source: "raya",
    meaning: "Applied (job seekers) or job posted (providers), out of answered calls with results.",
    definition: "Connected calls with the outcome ÷ connected calls where the bot recorded results (its output fields are filled).",
  },
  {
    id: "bot-result-share", area: "Raya calls", label: "Bot result shares", source: "raya",
    meaning: "Each outcome as a share of answered calls with recorded results.",
    definition: "Connected calls with the outcome ÷ connected calls whose output fields are filled. Engaged is read from a different field, so its share can go above 100% for bots that report it without other fields.",
  },
  {
    id: "dkb-job-checked", area: "Raya calls", label: "Job checked / New job posted", source: "raya",
    meaning: "Provider calls where the bot confirmed a job, or a new job was posted.",
    definition: "Connected DKB calls with the flag ÷ connected calls with recorded results.",
  },
  {
    id: "daily-results", area: "Raya calls", label: "Daily results", source: "raya",
    meaning: "Calls and outcomes per IST calendar day.",
    definition: "Per day: calls, connected calls (inbound included), engaged and applied. Days with no calls show as 0. A day that is still running shows as Today so far.",
  },
  {
    id: "live-status", area: "Raya calls", label: "Live batch status", source: "raya",
    meaning: "Contacts in the batch by current Raya status, read live.",
    definition: "Pending, Calling, Picked up, Completed, Unanswered and Failed as Raya reports them. Picked up overlaps Completed, so the tiles do not add up to the total. When Raya gives no counters, up to 1,000 contacts are sampled and scaled to the batch size.",
  },
  {
    id: "batch-settings", area: "Raya calls", label: "Batch settings", source: "raya",
    meaning: "This batch's own calling lines, retries and schedule.",
    definition: "Concurrency = lines this batch may use at once. Max retries = extra attempts per contact. Retry after = hours before a retry. Set at launch in Raya.",
  },
  {
    id: "batch-funnel", area: "Raya calls", label: "Batch funnel", source: "raya",
    meaning: "People in the list, dialled, reached, engaged and applied.",
    definition: "In the list = contacts uploaded (or dialled, if higher). Dialled, Reached, Engaged and Applied count different people (phone, or call id when no phone). Engaged and Applied are people with at least one such call; blank when the bot does not report it.",
  },
  {
    id: "retries", area: "Raya calls", label: "Retries", source: "raya",
    meaning: "Which attempt first reached each person, and attempts on people never reached.",
    definition: "Reached people grouped by the attempt number of their first connected call; never-reached people by how many times they were tried (4+ together).",
  },
  {
    id: "talk-time", area: "Raya calls", label: "Talk time", source: "raya",
    meaning: "Connected calls grouped by length.",
    definition: "Connected calls with a reported duration, in length bands.",
  },
  {
    id: "calls-by-time", area: "Raya calls", label: "Calls by day and hour", source: "raya",
    meaning: "When calls were made and answered (IST).",
    definition: "Calls per IST day and hour. Unanswered = calls minus connected, so it includes failed and busy calls. Best and worst need at least 50 calls a day or 30 an hour.",
  },
  {
    id: "batch-peers", area: "Raya calls", label: "Same bot, other campaigns", source: "raya",
    meaning: "This batch next to the same bot's recent batches.",
    definition: "Up to 11 recent batches of the same bot. Stage shares are of answered calls with a known stage; short talk (under 60 s) has no column, so shares do not add to 100%.",
  },
  {
    id: "data-last-sync", area: "Data & sync", label: "Last successful sync", source: "raya",
    meaning: "When the last complete Raya copy run started.",
    definition: "Start time of the newest sync run that finished without error.",
  },
  {
    id: "data-calls-24h", area: "Data & sync", label: "Calls · last 24 h", source: "raya",
    meaning: "Calls stored that started in the last 24 hours.",
    definition: "Rolling 24 hours by call start time, test and inbound calls included.",
  },
  {
    id: "data-batches", area: "Data & sync", label: "Batches stored", source: "raya",
    meaning: "Raya calling batches copied here.",
    definition: "Every batch row in the Raya copy.",
  },
  {
    id: "data-agents", area: "Data & sync", label: "Agents tracked", source: "app",
    meaning: "Bots registered in this dashboard.",
    definition: "Every registered bot for any program, retired included.",
  },
  {
    id: "data-raya-total", area: "Data & sync", label: "Raya total", source: "raya",
    meaning: "Calls Raya reported for this bot at the last pass.",
    definition: "The total from Raya's call list at the last complete pass. Stored = calls copied here for the bot, test calls included. Resume offset = the page a paused pass will continue from.",
  },
  {
    id: "data-calls-written", area: "Data & sync", label: "Calls written", source: "raya",
    meaning: "Calls saved by this run.",
    definition: "Calls written in the run. A call re-written by a later run counts again, so this is not new calls.",
  },
  {
    id: "data-sheet-rows", area: "Data & sync", label: "Sheet rows", source: "snapshot",
    meaning: "Rows in the program's call sheet copy after the last sheet sync.",
    definition: "KKB: all KKB call rows after the master-sheet sync. DKB: rows read from the connected sheets.",
  },
  {
    id: "spoke-with-person", area: "Calls overview", label: "Spoke with a person", source: "raya",
    meaning: "People who said more than hello on at least one connected call.",
    definition: "Different people with a connected call whose transcript reached the opening, short talk or talk stage. Voicemail and pick-ups with no words after hello do not count. Calls whose transcript is not read yet do not count either, so this can rise after the next sync.",
    excludes: "Voicemail, silent pick-ups, unread transcripts, test calls.",
  },
  {
    id: "people-funnel", area: "Calls overview", label: "From call to application", source: "raya",
    meaning: "Different people at each step, from first dial to applying.",
    definition: "Each step counts different people (by phone number) who reached it on any call in the dates: called, picked up (any connected call, voicemail included), spoke (said more than hello), stayed 90 s or more, engaged, shown jobs, applied. Engaged, shown jobs and applied come from the bot's output, so bots that do not report them add no one to those steps.",
    formula: "Step share = people at this step ÷ people called; step-to-step = people at this step ÷ people at the step before",
  },
  {
    id: "people-engaged", area: "Calls overview", label: "Engaged people", source: "raya",
    meaning: "Different people the bot marked as engaged on any call.",
    definition: "People with at least one call whose bot output says engaged. The rate uses only people whose calls carry an engaged value, so bots that never report it are left out of the base.",
    formula: "Engaged people ÷ people with an engaged value",
  },
  {
    id: "people-jobs-shown", area: "Calls overview", label: "Shown jobs", source: "raya",
    meaning: "Different people the bot read at least one job to.",
    definition: "People with at least one call whose bot output has jobs_shown = yes.",
  },
  {
    id: "people-applied", area: "Calls overview", label: "Applied people", source: "raya",
    meaning: "Different people who applied to a job on any call.",
    definition: "People with at least one call whose bot output says applied. Calls with applications are shown alongside. Bots that do not report applications add no one.",
    formula: "Applied people ÷ people called",
  },
  {
    id: "tries-to-reach", area: "Calls overview", label: "Tries to reach", source: "raya",
    meaning: "For people who picked up: on which dial they first picked up.",
    definition: "Each person's calls are put in time order; the first connected call's position is the try. 4 means the fourth try or later. Only calls inside the selected dates count, so a person first dialled earlier starts again at 1.",
  },
  {
    id: "calls-per-person", area: "Calls overview", label: "Calls per person", source: "raya",
    meaning: "How many times each person was dialled in the dates, and how many of them ever picked up.",
    definition: "Calls per different phone number inside the selected dates, grouped 1, 2, 3 and 4 or more.",
  },
  {
    id: "pickup-by-hour", area: "Calls overview", label: "Pick-up by hour", source: "raya",
    meaning: "Share of calls answered, by the hour the call started (IST).",
    definition: "Connected calls ÷ calls for each start hour in India time. Inbound calls are included because they share the hour. Hours with few calls swing a lot, so the call count is shown next to the rate.",
    formula: "Connected calls ÷ calls, per hour",
  },
  {
    id: "pickup-by-weekday", area: "Calls overview", label: "Pick-up by weekday", source: "raya",
    meaning: "Share of calls answered and share where a person spoke, by day of the week (IST).",
    definition: "Connected calls ÷ calls, and calls where a person spoke ÷ calls, for each IST weekday in the dates.",
    formula: "Connected calls ÷ calls; spoke calls ÷ calls",
  },
  {
    id: "bot-pickup", area: "Calls overview", label: "Pick-up and talk by bot", source: "raya",
    meaning: "For each bot: how many calls connected, hit voicemail, or reached a person who spoke.",
    definition: "Per bot, all calls in the dates (both directions). Picked up = connected ÷ calls. Voicemail = connected calls whose transcript shows voicemail ÷ connected calls. Spoke = calls where the person said more than hello ÷ calls.",
    formula: "Connected ÷ calls; voicemail ÷ connected; spoke ÷ calls",
  },
];

const BY_ID = new Map(TERMS.map((t) => [t.id, t]));

export function termOf(id: string): Term | undefined {
  return BY_ID.get(id);
}
