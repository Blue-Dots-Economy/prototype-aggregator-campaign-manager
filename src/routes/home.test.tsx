// Home for the pilot: call tiles must show an error instead of spinning, and rows keep the period.
import { describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
const search = vi.hoisted(() => ({ s: {} as Record<string, string> }));
const q = vi.hoisted(() => ({ callsError: false }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: object) => ({ options: opts, useSearch: () => search.s, useNavigate: () => () => {} }),
  Link: ({ children, to, params, search: s }: { children: unknown; to: string; params?: Record<string, string>; search?: Record<string, string> }) => {
    const path = Object.entries(params ?? {}).reduce((p, [k, v]) => p.replace(`$${k}`, v), to);
    const qs = s ? `?${new URLSearchParams(Object.entries(s).filter(([, v]) => v !== undefined) as [string, string][])}` : "";
    return <a href={path + qs}>{children as never}</a>;
  },
}));
const ok = (data: unknown) => ({ data, isError: false, isPending: false, error: null, refetch: () => {} });
const failed = { data: undefined, isError: true, isPending: false, error: new Error("calls broke"), refetch: () => {} };
vi.mock("@/components/v2/home/queries", () => ({
  useCalls: () => ({ overview: ok({ agents: [{ agent_id: "a1", program: "kkb", city: "gzb", calls: 10, connected: 5, applied: 1, counts: {} }] }), calls: q.callsError ? failed : ok({ now: { agents: [] } }) }),
  useRegistry: () => ok({ asOf: "2026-12-15T00:00:00Z", cities: { UP: { ok: true, counts: { liveSeekers: 1, liveSeekersPrev: 1, draftSeekers: 0, liveJobs: 1, liveJobsPrev: 1, draftJobs: 0, applications: 1, applicationsPrev: 1 } }, KA: { ok: true, counts: { liveSeekers: 1, liveSeekersPrev: 1, draftSeekers: 0, liveJobs: 1, liveJobsPrev: 1, draftJobs: 0, applications: 1, applicationsPrev: 1 } } } }),
  useBots: () => ok([{ agent_id: "a1", name: "Bot A", program: "kkb", city: "gzb" }]),
  useIssues: () => ok({ issues: [] }),
  useSync: () => ok(undefined),
  useLiveBatches: () => ok({ batches: [] }),
  voicemailByAgent: () => ({}),
}));
vi.mock("@/lib/results-cities", async (orig) => ({ ...(await orig<object>()), agentCity: () => "gzb" }));
import { Route } from "./home";

const render = () => { const C = (Route as unknown as { options: { component: () => ReactElement } }).options.component; return renderToString(<C />); };

describe("Home", () => {
  it("shows an error, not skeletons, when the calls detail fails", () => {
    q.callsError = true; search.s = {};
    const html = render();
    expect(html).toContain("Call numbers could not load");
    expect(html).toContain("calls broke");
  });
  it("city and bot rows keep the chosen period", () => {
    q.callsError = false; search.s = { period: "last_30_days" };
    const html = render();
    expect(html).toContain('href="/city/ghaziabad?period=last_30_days"');
    expect(html).toContain('href="/bots/a1?period=last_30_days"');
  });
});
