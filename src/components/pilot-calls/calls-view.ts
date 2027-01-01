// URL state and per-program columns for the pilot Calls page.
import { humanizeCampaignType } from "@/lib/campaign-name";
import type { CallRow, CallsCity, CallsProgram, CallsStatus } from "@/lib/calls-list.functions";

export type CallsSearch = { program?: CallsProgram; city?: CallsCity; from?: string; to?: string; status?: CallsStatus };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Keeps only values the server accepts; anything else falls back to the page default. */
export function parseCallsSearch(s: Record<string, unknown>): CallsSearch {
  const out: CallsSearch = {};
  if (s.program === "kkb" || s.program === "dkb") out.program = s.program;
  if (s.city === "Ghaziabad" || s.city === "Hubli-Dharwad") out.city = s.city;
  if (typeof s.from === "string" && DAY.test(s.from)) out.from = s.from;
  if (typeof s.to === "string" && DAY.test(s.to)) out.to = s.to;
  if (typeof s.status === "string" && (statusesFor(out.program ?? "kkb") as string[]).includes(s.status)) out.status = s.status as CallsStatus;
  return out;
}

/** "Applied to a job" is a job seeker outcome, so DKB (employers) has no such filter. */
export function statusesFor(program: CallsProgram): CallsStatus[] {
  return program === "kkb" ? ["all", "answered", "unanswered", "applied"] : ["all", "answered", "unanswered"];
}

/** Intent and drop reason are recorded on KKB calls only; job status on DKB calls only. */
export function extraColumnsFor(program: CallsProgram): Array<"intent" | "drop" | "job"> {
  return program === "kkb" ? ["intent", "drop"] : ["job"];
}

export const fmtDay = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }) : "–";

export const campaignOf = (r: Pick<CallRow, "campaign_type" | "language" | "channel">) =>
  [r.campaign_type ? humanizeCampaignType(r.campaign_type) : null, r.language, r.channel === "inbound" ? "inbound" : null].filter(Boolean).join(" · ") || "–";

/** A stored call outcome ("no_answer", "completed") as words: "No answer", "Completed". */
export const outcomeText = (o: string) => { const t = o.trim().replace(/_/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };
