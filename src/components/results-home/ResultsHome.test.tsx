import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

const metrics = {
  kkb: { totalCalls: 1000, answeredCalls: 400, seekers: 900, answeredSeekers: 350, engagedCalls: 200, engagedSeekers: 180, jobsShownSeekers: 120, highIntentSeekers: 60, appliedSeekers: 30, applicationsTotal: 45, avgDuration: 42 },
  dkb: { totalCalls: 100, answeredCalls: 50, productiveCalls: 20, newJobsPosted: 7, newOpenings: 15, providerFunnel: [{ key: "new_jobs", providers: 7, openings: 15, calls: 9 }] },
};
const payload = (id: "kkb" | "dkb") => ({
  source: "snapshot", metrics: metrics[id],
  aggregates: { perDay: [{ date: "2026-12-10", rows: 10, answered: 4, engaged: 2, converted: 1, high_intent: 1 }], drops: [{ reason: "Hung up", count: 9 }], outcomes: [], intents: [{ score: "0", count: 777 }, { score: "6", count: 3 }], jobStatus: id === "dkb" ? [{ status: "Active", count: 21 }] : [] },
});
vi.mock("@/programs/useProgramAggregates", () => ({
  useProgramAggregates: (config: { id: "kkb" | "dkb" }) => ({ data: payload(config.id), isFetching: false, isError: false }),
  useKkbCallOutcomes: () => ({ data: [{ outcome: "Not dialled", n: 654 }], isPlaceholderData: false, isError: false }),
  useCampaignList: () => ({ data: [{ campaignType: "Mela Push", campaignDate: "2026-12-10", language: "hi", region: "GZB", totalCalls: 10, answered: 4, engaged: 2, highIntent: 1, converted: 1 }], isLoading: false }),
}));
const arm = { seekers: { signedUp: 40, started: 30, live: 20, applied: 5, fields: { total: 20, location: 12 } } };
vi.mock("@tanstack/react-query", () => ({ useQueries: ({ queries }: { queries: unknown[] }) => queries.map(() => ({ data: { arms: { a: arm } }, isLoading: false, isError: false })) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/district-extras.functions", () => ({ fetchDistrictExtras: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock("@/auth/context", () => ({ useAuth: () => ({ session: null }) }));

import { ResultsHome } from "./ResultsHome";

describe("ResultsHome", () => {
  it("renders every section from the campaign data", () => {
    const html = renderToString(<ResultsHome />);
    for (const t of ["Results", "Total calls", "People who applied", "Joined Blue Dots", "Employers who posted jobs", "More detail", "Intent score (KKB)", "Call outcomes (KKB)", "Daily trend", "What moved", "Recent campaigns", "Mela Push", "By city", "Job seeker funnel (KKB)", "Job provider funnel (DKB)", "This period at a glance", "Why calls ended", "Hung up", "Job applications on calls (KKB)", "Applications per call", "Blue Dotted profiles", "Joined through a bot call", "Profiles with a location", "Location captured", "Job status (DKB)", "Rows uploaded", "Answered (% of rows)"]) expect(html, t).toContain(t);
    expect(html).toContain("1,100"); // calls, both programs
    expect(html).toContain("654"); // KKB outcomes come from the Campaign Overview read
    expect(html).not.toContain("777"); // rows without an intent score are not "Score 0"
    expect(html).toContain("Active"); // job status is an employer (DKB) answer
    expect(html).toMatch(/Job posted<\/span><span[^>]*>9\D/); // calls in the calls funnel, not the 7 employers
    expect(html).toContain("80"); // joined: UP + KA reads, 40 each
    expect(html).toMatch(/vs \d+ \w+ – \d+ \w+/); // change label names the previous dates
  });
});
