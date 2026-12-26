import { createServerFn } from "@tanstack/react-start";
// campaign_date is text and may carry a time ("2026-12-17 10:00"), so the end bound is "before the next day".
const nextDay = (d: string) => new Date(Date.parse(d + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10);

// Calls page (pilot, /results/calls): one page of calls from call_rows, the campaign data behind Results.
// No `data` jsonb in the list (detoasting transcripts times out on 76k+ rows); the drawer loads one call at a time.
export type CallsProgram = "kkb" | "dkb";
export type CallsCity = "Ghaziabad" | "Hubli-Dharwad";
export type CallsStatus = "all" | "answered" | "unanswered" | "applied";
export type CallsListInput = { program: CallsProgram; city: CallsCity; from: string; to: string; status?: CallsStatus; offset?: number };
export type CallRow = {
  call_id: string; campaign_date: string | null; campaign_type: string | null; language: string | null;
  call_outcome: string | null; call_duration_seconds: number | null; intent_score: number | null;
  drop_reason: string | null; job_status: string | null; channel: string | null;
  call_answered: boolean | null; applied_to_job: boolean | null;
};
export const CALLS_PAGE = 50;
const COLS = "call_id, campaign_date, campaign_type, language, call_outcome, call_duration_seconds, intent_score, drop_reason, job_status, channel, call_answered, applied_to_job";
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function validateCallsInput(d: CallsListInput): CallsListInput {
  if (d.program !== "kkb" && d.program !== "dkb") throw new Error("Invalid program");
  if (d.city !== "Ghaziabad" && d.city !== "Hubli-Dharwad") throw new Error("Invalid city");
  if (!DAY.test(d.from) || !DAY.test(d.to) || d.from > d.to) throw new Error("Invalid dates");
  const status = d.status ?? "all";
  if (!["all", "answered", "unanswered", "applied"].includes(status)) throw new Error("Invalid status");
  const offset = Math.max(0, Math.min(100_000, Math.floor(Number(d.offset ?? 0)) || 0));
  return { program: d.program, city: d.city, from: d.from, to: d.to, status, offset };
}

export const fetchCallsList = createServerFn({ method: "GET" })
  .inputValidator(validateCallsInput)
  .handler(async ({ data }): Promise<{ rows: CallRow[]; hasMore: boolean }> => {
    const { requireSessionRead } = await import("./write-auth.server");
    const { isResultsPilot } = await import("@/auth/permissions");
    if (!isResultsPilot(await requireSessionRead())) throw new Error("Unauthorized");
    const { campaignReadScope } = await import("./blue-dots-auth.server");
    // Voicera logins are narrowed to Hubli-Dharwad KKB here, as on every campaign read.
    const scope = await campaignReadScope({ ...data, dataset: data.program as string, cityCampaign: data.city as string, dateFrom: data.from as string | null });
    const program = scope.dataset as CallsProgram;
    const city = scope.cityCampaign as CallsCity;
    const from = scope.dateFrom && scope.dateFrom > data.from ? scope.dateFrom : data.from;
    const { sbForRead, usesSecondProject } = await import("@/lib/db.server");
    const client = await sbForRead(program, city === "Hubli-Dharwad" ? "KA" : undefined);
    let query = client.from("call_rows").select(COLS)
      .eq("program", program)
      .gte("campaign_date", from).lt("campaign_date", nextDay(data.to));
    // Same Ghaziabad rule as cityFilter in review.functions.ts: the cutover project is Ghaziabad-only and its rows often carry no city.
    if (city !== "Ghaziabad") query = query.eq("city_campaign", city);
    else if (!usesSecondProject(program)) query = query.or("city_campaign.eq.Ghaziabad,city_campaign.eq.Samadhan,language.ilike.hindi");
    if (data.status === "answered") query = query.eq("call_answered", true);
    if (data.status === "unanswered") query = query.not("call_answered", "is", true); // false or not recorded
    if (data.status === "applied") query = query.eq("applied_to_job", true);
    const offset = data.offset ?? 0;
    // One extra row says whether another page exists, without a slow exact count.
    const { data: rows, error } = await query
      .order("campaign_date", { ascending: false }).order("id", { ascending: false })
      .range(offset, offset + CALLS_PAGE);
    if (error) throw new Error(error.message);
    const list = (rows ?? []) as unknown as CallRow[];
    return { rows: list.slice(0, CALLS_PAGE), hasMore: list.length > CALLS_PAGE };
  });

