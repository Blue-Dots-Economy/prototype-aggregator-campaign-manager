import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { mergeCampaigns, type RequestRow } from "@/lib/pilot-campaigns";

const req = (id: string, status: string): RequestRow => ({
  id, created_at: "2026-12-14T00:00:00Z", updated_at: "2026-12-14T00:00:00Z", program: "kkb", agent_name: "Seeker bot", batch_name: `Hubli recall ${id}`,
  campaign_day: null, campaign_date: "2026-12-16", campaign_type: null, region: "KA", language: "kn", city_campaign: null, channel: "outbound",
  cohort_intent: null, contact_count: 800, schedule: null, concurrency: 5, max_retries: 2, retry_after_hrs: 4, requested_by: "a@b.org", status,
  batch_id: null, decline_reason: null, note: null,
});
const rows = mergeCampaigns(
  [{ campaignType: "KKB_Hindi_Day24", campaignDate: "2026-12-10", language: "hi", region: "GZB", totalCalls: 1200, answered: 480, engaged: 200, highIntent: 50, converted: 20 }],
  [req("1", "pending")],
  [],
);
vi.mock("./hooks", () => ({ usePilotCampaignRows: () => ({ rows, loading: false, error: null, refetch: () => {}, requestsError: null, liveError: null, liveLoading: false }) }));
vi.mock("@/programs/context", () => ({ useProgram: () => ({ programId: "kkb", setProgramId: () => {} }) }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

import { PilotCampaignsPage } from "./PilotCampaignsPage";

describe("PilotCampaignsPage", () => {
  it("renders tabs with counts and one row per campaign", () => {
    const html = renderToString(<PilotCampaignsPage />);
    for (const t of ["Campaigns", "Planned", "Scheduled", "Running", "Finished", "All", "Calls or rows", "rows uploaded", "of rows", "Last activity", "KKB · Hindi · Day 24", "Hubli recall 1", "Seeker bot"]) expect(html, t).toContain(t);
    expect(html).toContain("1,200");
    expect(html).toContain("40.0%");
  });
});
