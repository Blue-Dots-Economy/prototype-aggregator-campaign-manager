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
const arm = { seekers: { signedUp: 40, started: 30, live: 20, applied: 5, fields: { total: 20, location: 12 } } };
vi.mock("@tanstack/react-query", () => ({ useQueries: ({ queries }: { queries: unknown[] }) => queries.map(() => ({ data: { arms: { a: arm } }, isLoading: false, isError: false })) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/district-extras.functions", () => ({ fetchDistrictExtras: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

import { ResultsHome } from "./ResultsHome";

describe("ResultsHome", () => {
  it("renders every section from the campaign data", () => {
    const html = renderToString(<ResultsHome />);
    for (const t of ["Results", "Total calls", "Answered calls", "Connect rate", "Intent score (KKB)", "Call outcomes (KKB)", "Daily trend", "What moved", "Recent campaigns", "Mela Push", "By city", "Job seeker funnel (KKB)", "Job provider funnel (DKB)", "This period at a glance", "Step 8 · Campaigns", "people clearly want a job now", "Why calls ended", "Hung up", "Job applications on calls (KKB)", "Applications per call", "Blue Dotted profiles", "Joined through a bot call", "Profiles with a location", "Location captured", "Jobs posted (DKB)"]) expect(html, t).toContain(t);
    expect(html).toContain("1,100"); // calls, both programs
    expect(html).toContain("80"); // joined: UP + KA reads, 40 each
    expect(html).toMatch(/vs \d+ \w+ – \d+ \w+/); // change label names the previous dates
  });
});
