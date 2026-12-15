// The pilot top bar: same controls in the same order on every page.
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const auth = vi.hoisted(() => ({ session: null as null | { role: string; email: string } }));
const path = vi.hoisted(() => ({ p: "/" }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: unknown; to: string }) => <a href={to}>{children as never}</a>,
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) => select({ location: { pathname: path.p } }),
  useNavigate: () => () => {},
}));
vi.mock("@tanstack/react-start", async (orig) => ({ ...(await orig<object>()), useServerFn: () => async () => ({ ok: true, rows: [] }) }));
vi.mock("@/auth/context", () => ({ useAuth: () => ({ session: auth.session, logout: () => {}, isAuthenticated: true, hydrated: true }) }));
vi.mock("@/programs/context", () => ({ useProgram: () => ({ config: { id: "kkb", label: "KKB", name: "KKB" }, programId: "kkb", setProgramId: () => {} }) }));
vi.mock("@/programs/useProgramAggregates", () => ({
  useSyncProgram: () => ({ isPending: false, mutate: () => {} }),
  useProgramAggregates: () => ({ data: { lastSyncedAt: new Date().toISOString() }, isSuccess: true }),
  useAutoFreshness: () => ({ isPending: false }),
}));
vi.mock("@/components/layout/PilotSyncLabel", () => ({ PilotSyncLabel: () => <span>Updated just now</span> }));
import { TopBar } from "./TopBar";

const PILOT = "gaurav.khandelwal@ekstepplus.org";
const render = (p: string, role = "admin") => { auth.session = { role, email: PILOT }; path.p = p; return renderToString(<QueryClientProvider client={new QueryClient()}><TopBar /></QueryClientProvider>); };
const refreshTag = (html: string) => html.match(/<button[^>]*aria-label="Refresh data"[^>]*>/)?.[0] ?? "";

describe("pilot TopBar", () => {
  it.each(["/home", "/bots", "/settings"])("%s: program switch, disabled Refresh, account menu, no chip", (p) => {
    const html = render(p);
    expect(html).toContain('aria-label="Select program"');
    expect(refreshTag(html)).toContain(" disabled=\"\"");
    expect(html).toContain('aria-label="Account menu"');
    expect(html).not.toContain("Concurrency");
  });
  it("Refresh is enabled on /campaigns", () => {
    const tag = refreshTag(render("/campaigns"));
    expect(tag).not.toBe("");
    expect(tag).not.toContain(" disabled=\"\"");
  });
  it("program buttons are disabled on My Bluedots", () => {
    expect(render("/user-level-analysis")).toMatch(/ disabled=""[^>]*aria-label="Show KKB program"|aria-label="Show KKB program"[^>]*disabled=""/);
  });
  it("controls appear in the same order", () => {
    const html = render("/review");
    const at = (s: string) => html.indexOf(s);
    expect(at('aria-label="Select program"')).toBeLessThan(at('aria-label="Refresh data"'));
    expect(at('aria-label="Refresh data"')).toBeLessThan(at('aria-label="Account menu"'));
  });
});
