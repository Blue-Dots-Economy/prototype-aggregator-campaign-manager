// URL state and per-program columns for the pilot Calls page.
import { humanizeCampaignType } from "@/lib/campaign-name";
import type { CallRow, CallsCity, CallsProgram, CallsStatus } from "@/lib/calls-list.functions";

export type CallsSearch = { program?: CallsProgram; city?: CallsCity; from?: string; to?: string; status?: CallsStatus };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day: 2026-02-30 or 2026-13-01 from a link are not. */
export const isDay = (d: unknown): d is string => typeof d === "string" && DAY.test(d) && Number.isFinite(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

/** Keeps only values the server accepts; anything else falls back to the page default. */
export function parseCallsSearch(s: Record<string, unknown>): CallsSearch {
  const out: CallsSearch = {};
  if (s.program === "kkb" || s.program === "dkb") out.program = s.program;
  if (s.city === "Ghaziabad" || s.city === "Hubli-Dharwad") out.city = s.city;
  if (isDay(s.from)) out.from = s.from;
  if (isDay(s.to)) out.to = s.to;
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

/** campaign_date is free text and can carry a time ("2026-12-17 10:00"): only its day is shown. `year` for ranges that cross a year. */
export const fmtDay = (d: string | null, year = false) => {
  const t = d ? Date.parse(`${d.slice(0, 10)}T00:00:00Z`) : NaN;
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" }) : d || "–";
};

export const campaignOf = (r: Pick<CallRow, "campaign_type" | "language" | "channel">) =>
  [r.campaign_type ? humanizeCampaignType(r.campaign_type) : null, r.language, r.channel === "inbound" ? "inbound" : null].filter(Boolean).join(" · ") || "–";

/** A stored call outcome ("no_answer", "completed") as words: "No answer", "Completed". */
export const outcomeText = (o: string) => { const t = o.trim().replace(/_/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };
