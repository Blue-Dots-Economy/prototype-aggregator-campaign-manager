import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { mergeCampaigns, type RequestRow } from "@/lib/pilot-campaigns";

const request: RequestRow = {
  id: "r1", created_at: "2026-12-09T00:00:00Z", updated_at: "2026-12-09T00:00:00Z", program: "kkb", agent_name: "Seeker bot", batch_name: "GZB Day 24",
  campaign_day: "Day 24", campaign_date: "2026-12-10", campaign_type: "KKB_Hindi_Day24", region: "GZB", language: "hi", city_campaign: "Ghaziabad",
  channel: "outbound", cohort_intent: "Applied last month", contact_count: 1500, schedule: { days: [3], start_time: "10:00", end_time: "18:00", timezone: "Asia/Kolkata" },
  concurrency: 5, max_retries: 2, retry_after_hrs: 4, requested_by: "a@b.org", status: "approved", batch_id: "b1", decline_reason: null, note: null,
};
const rows = mergeCampaigns(
  [{ campaignType: "KKB_Hindi_Day24", campaignDate: "2026-12-10", language: "hi", region: "GZB", totalCalls: 1000, answered: 400, engaged: 180, highIntent: 60, converted: 30 }],
  [request],
  [],
);
const payload = {
  source: "snapshot",
  metrics: { totalCalls: 1000, answeredCalls: 400, seekers: 900, answeredSeekers: 350, engagedSeekers: 180, jobsShownSeekers: 120, highIntentSeekers: 60, appliedSeekers: 30, applicationsTotal: 45 },
  aggregates: { perDay: [{ date: "2026-12-10", rows: 1000, answered: 400, engaged: 180, converted: 30, high_intent: 60 }], drops: [{ reason: "Hung up", count: 9 }], outcomes: [], intents: [] },
};
vi.mock("./hooks", () => ({ usePilotCampaignRows: () => ({ rows, loading: false, error: null, refetch: () => {}, requestsError: null, liveError: null, liveLoading: false }) }));
vi.mock("@/programs/context", () => ({ useProgram: () => ({ programId: "kkb", setProgramId: () => {} }) }));
const aggFilters = vi.hoisted(() => [] as unknown[]);
vi.mock("@/programs/useProgramAggregates", () => ({ useProgramAggregates: (_c: unknown, f: unknown) => (aggFilters.push(f), { data: payload, isError: false, refetch: () => {} }) }));
vi.mock("@/components/campaigns/CampaignVerdict", () => ({ CampaignVerdict: () => <div>Drop-cause insights</div> }));
vi.mock("@/components/campaigns/CampaignVerdictDkb", () => ({ CampaignVerdictDkb: () => <div>DKB insights</div> }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

import { PilotCampaignPage } from "./PilotCampaignPage";

describe("PilotCampaignPage", () => {
  it("renders plan, KPIs, funnel, drop reasons and the honest per-call note", () => {
    const html = renderToString(<PilotCampaignPage campaign="KKB_Hindi_Day24" date="2026-12-10" />);
    for (const t of [
      "Campaigns", "Dec 10, 2026", "KKB · Hindi · Day 24", "Finished", "Plan &amp; schedule", "Applied last month", "Wed · 10:00–18:00 Asia/Kolkata",
      "Connect rate", "40.0%", "Who we reached", "Funnel in people", "Shown jobs", "Biggest drop", "Why calls ended", "Hung up",
      "Drop-cause insights", "Calls per day", "Needs the Raya call copy, which is empty in this project.",
    ]) expect(html, t).toContain(t);
    expect(html).toContain("−550"); // 900 called -> 350 answered
    // One city's row reads only that city, not both cities' same-day runs.
    expect(aggFilters.at(-1)).toMatchObject({ campaign: "KKB_Hindi_Day24", state: "GZB" });
  });

  it("says when the campaign is not found", () => {
    expect(renderToString(<PilotCampaignPage campaign="Nope" />)).toContain("Campaign not found");
  });
});
