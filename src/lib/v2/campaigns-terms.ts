import type { Term } from "@/lib/glossary";

// One meaning per column on the pilot Campaigns pages. Kept here so the shared glossary stays untouched;
// the integrator may move these into src/lib/glossary.ts.
const t = (id: string, label: string, meaning: string, definition: string, extra: Partial<Term> = {}): Term =>
  ({ id, label, meaning, definition, source: "snapshot", area: "Campaigns (pilot)", ...extra });

export const CAMPAIGN_TERMS = {
  uploaded: t("v2-uploaded", "Uploaded", "Every row for this campaign day in the call sheet.",
    "All call sheet rows with this campaign type and campaign date, dialled or not."),
  dialled: t("v2-dialled", "Dialled", "Rows the bot actually rang.",
    "KKB: rows whose outcome is not \"pending\" and does not start with \"not dialled\". DKB sheets have no not-dialled rows, so every DKB row counts.",
    { excludes: "Uploaded rows that were never rung." }),
  answered: t("v2-answered", "Answered", "A person picked up.",
    "Dialled rows with call_answered true. Rows whose outcome says voicemail are left out and counted apart.",
    { formula: "Answer rate = answered ÷ dialled", excludes: "Voicemail." }),
  applied: t("v2-applied", "Applied", "An application was submitted on the call.",
    "Answered rows with applied_to_job true. Attempts that failed are shown apart as \"failed\".",
    { formula: "Applied ÷ answered", excludes: "Failed application attempts." }),
  checked: t("v2-job-checked", "Job checked", "The bot learnt whether the employer's job is still open.",
    "Answered DKB rows whose job status is active or closed.",
    { formula: "Job checked ÷ answered" }),
  previous: t("v2-vs-previous", "vs previous", "Change against the last campaign of the same type in the same city.",
    "Same type = the campaign name without its day number or date (KKB_Hindi_Day24 and KKB_Hindi_Day23 match). Only the 30 days before the period are searched. Differences are in percentage points.",
    { excludes: "Campaigns in the other city." }),
  n: t("v2-n", "n", "How many dialled rows the rates rest on.",
    "Dialled rows for the campaign day. Under 30 is marked thin and should not be read as a trend."),
} satisfies Record<string, Term>;
