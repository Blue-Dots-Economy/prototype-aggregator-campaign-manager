import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

const metrics = {
  kkb: { totalCalls: 1000, answeredCalls: 400, seekers: 900, answeredSeekers: 350, engagedCalls: 200, engagedSeekers: 180, jobsShownSeekers: 120, highIntentSeekers: 60, appliedSeekers: 30, applicationsTotal: 45, avgDuration: 42 },
  dkb: { totalCalls: 100, answeredCalls: 50, productiveCalls: 20, newJobsPosted: 7, newOpenings: 15 },
};
const payload = (id: "kkb" | "dkb") => ({
  source: "snapshot", metrics: metrics[id],
  aggregates: { perDay: [{ date: "2026-12-10", rows: 10, answered: 4, engaged: 2, converted: 1, high_intent: 1 }], drops: [{ reason: "Hung up", count: 9 }], outcomes: [{ outcome: "Applied", count: 3 }] },
});
vi.mock("@/programs/useProgramAggregates", () => ({
  useProgramAggregates: (config: { id: "kkb" | "dkb" }) => ({ data: payload(config.id), isFetching: false, isError: false }),
  useCampaignList: () => ({ data: [{ campaignType: "Mela Push", campaignDate: "2026-12-10", language: "hi", region: "GZB", totalCalls: 10, answered: 4, engaged: 2, highIntent: 1, converted: 1 }], isLoading: false }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

import { ResultsHome } from "./ResultsHome";

describe("ResultsHome", () => {
  it("renders every section from the campaign data", () => {
    const html = renderToString(<ResultsHome />);
    for (const t of ["Results", "Connect rate", "Daily trend", "What moved", "Recent campaigns", "Mela Push", "By city", "Job seeker bots (KKB)", "Job provider bots (DKB)", "Why calls ended", "Hung up"]) expect(html, t).toContain(t);
    expect(html).toContain("1,100"); // calls, both programs
  });
});
