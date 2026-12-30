import { beforeEach, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
const m = vi.hoisted(() => ({ aggregate: vi.fn(), overview: vi.fn(), kpi: vi.fn(), placeholder: true, calls: 0 }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => {} }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn, createServerOnlyFn: (fn: unknown) => fn, createServerFn: () => { const b = { inputValidator: () => b, handler: () => () => {} }; return b; } }));
vi.mock("@/auth/context", () => ({ useAuth: () => ({ session: { role: "admin", email: "test@example.invalid" } }) }));
vi.mock("@/components/explain/ExplainContext", () => ({ useExplain: () => false }));
vi.mock("@/programs/useProgramAggregates", () => ({ useProgramAggregates: m.aggregate,
  useKkbDropAnalysis: () => ({ data: { stages: [], buckets: [] } }), useDkbDropAnalysis: () => ({ data: { stages: [], buckets: [] } }),
  useFunnelDurations: () => ({ data: {} }), useKkbCallOutcomes: () => ({ data: {} }),
}));
vi.mock("./program-overviews", () => ({ KkbOverviewMetrics: (props: unknown) => { m.overview(props); return null; }, DkbOverviewMetrics: (props: unknown) => { m.overview(props); return null; } }));
vi.mock("@/components/KpiCard", () => ({ KpiCard: (props: unknown) => { m.kpi(props); return null; } }));
vi.mock("./NorthStarMetrics", () => ({ NorthStarMetrics: () => null }));
import { ProgramAnalytics } from "./ProgramAnalytics";
import { registry } from "@/programs/registry";
beforeEach(() => {
  vi.clearAllMocks(); m.calls = 0; m.placeholder = true;
  m.aggregate.mockImplementation(() => ({ isPlaceholderData: m.calls++ > 0 && m.placeholder,
    data: { metrics: { totalCalls: 100, answeredCalls: 50 }, aggregates: { kpis: { calls: 100 }, perDay: [{ high_intent: 99 }], intents: [], regions: [], phases: [], jobStatus: [], outcomes: [], dkbIntents: [] } },
  }));
});
it.each([undefined, { mode: "state-average" as const, region: "GZB", label: "Region" }])("ignores placeholder metrics and KPIs for %o", (comparison) => {
  const props = { config: registry.kkb, filters: { state: "all", dateFrom: "2026-12-10", dateTo: "2026-12-12", campaignType: "all", channel: "all" } as const, comparison };
  renderToString(<ProgramAnalytics {...props} />);
  expect(m.overview).toHaveBeenCalledWith(expect.objectContaining({ previous: undefined }));
  expect(m.kpi.mock.calls.every((c) => c[0].previous === null)).toBe(true);
  m.calls = 0; m.placeholder = false; m.overview.mockClear();
  renderToString(<ProgramAnalytics {...props} />);
  expect(m.overview).toHaveBeenCalledWith(expect.objectContaining({ previous: { totalCalls: 100, answeredCalls: 50 } }));
});
