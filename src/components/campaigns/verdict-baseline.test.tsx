import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
const m = vi.hoisted(() => ({ insights: vi.fn(), jobs: 12 }));
vi.mock("@/programs/context", () => ({ useProgram: () => ({ config: { id: "kkb" } }) }));
vi.mock("@/components/explain/ExplainContext", () => ({ useExplain: () => false }));
vi.mock("@/components/explain/TermLabel", () => ({ TermLabel: ({ children }: { children?: React.ReactNode }) => <>{children}</> }));
vi.mock("@/programs/useProgramAggregates", () => ({
  useCampaignList: () => ({ data: [], isLoading: false, isError: false }),
  useProgramAggregates: (_c: unknown, f: { campaign?: string }) => ({ data: { metrics: f.campaign ? {
    totalCalls: 100, answeredCalls: 20, engagedCalls: 5, productiveCalls: 5, jobsShownCalls: 5,
    highIntentCalls: 5, appliedSeekers: 2, answeredSeekers: 20, companiesCalled: 100, newJobsPosted: m.jobs, jobsActive: 0,
  } : { totalCalls: 100, answeredCalls: 80, engagedCalls: 60, productiveCalls: 60, jobsShownCalls: 60,
    highIntentCalls: 60, appliedSeekers: 60, answeredSeekers: 80, companiesCalled: 100, newJobsPosted: 40, jobsActive: 0,
  } }, isLoading: false, isError: false }),
}));
vi.mock("@/programs/useCampaignInsights", () => ({ useCampaignInsights: m.insights }));
vi.mock("@/programs/useDkbCampaignInsights", () => ({ useDkbCampaignInsights: m.insights }));
import { CampaignVerdict } from "./CampaignVerdict";
import { CampaignVerdictDkb } from "./CampaignVerdictDkb";
import { CampaignSuccessDkb } from "./CampaignSuccessDkb";
beforeEach(() => {
  vi.clearAllMocks(); m.jobs = 12;
  m.insights.mockImplementation((_campaign: string, f: { dateFrom?: string | null }) => ({
    data: { sampleCalls: 100, phaseShare: [{ phaseKey: "intro", phaseLabel: "Introduction", campaignPct: 70, regionPct: f.dateFrom ? 70 : 10 }], highIntentNonApply: { top: [] } },
    isLoading: false, isError: false, isPlaceholderData: false,
  }));
});
describe("campaign drop baseline", () => {
  it.each([[CampaignVerdict, "an application"], [CampaignVerdictDkb, "a new job"]] as const)("uses an undated second insights call for %s", (Component, outcome) => {
    const html = renderToString(<Component campaign="KKB_Day1" region="GZB" filters={{ dateFrom: "2026-12-10", dateTo: "2026-12-10" }} />);
    expect(m.insights).toHaveBeenCalledWith("KKB_Day1", expect.objectContaining({ dateFrom: null, dateTo: null }));
    expect(html).toContain(`of answered calls without ${outcome}`);
    expect(html).toContain("usually 10%");
    const pickup = html.slice(html.indexOf("Pickup rate:"), html.indexOf("</li>", html.indexOf("Pickup rate:")));
    expect(pickup).not.toContain("Why:");
  });
});
it("distinguishes a below-baseline outcome from fewer than ten results", () => {
  const props = { campaign: "DKB_Day1", language: null, region: "GZB", campaignDate: null };
  expect(renderToString(<CampaignSuccessDkb {...props} />)).toContain("Below the GZB outcome rate");
  m.jobs = 9;
  expect(renderToString(<CampaignSuccessDkb {...props} />)).toContain("Too few results");
});
