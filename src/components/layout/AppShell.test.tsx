// Every login gets the legacy layout and no links to removed pages.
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
import { AppShell } from "./AppShell";
import { ThemeProvider } from "@/lib/theme";
import { ExplainContext } from "@/components/explain/ExplainContext";
import { MetricCard } from "@/components/metrics/MetricCard";
import { PageHeader } from "@/components/explain/PageHeader";
import { TermLabel } from "@/components/explain/TermLabel";
const render = (role: string, email: string, p: string) => { auth.session = { role, email }; path.p = p; return renderToString(<QueryClientProvider client={new QueryClient()}><ThemeProvider><AppShell><div>page</div></AppShell></ThemeProvider></QueryClientProvider>); };
const PILOT_LINKS = ['href="/results"', 'href="/calls"', 'href="/bot-doctor"', 'href="/tonight"', 'href="/data"', 'href="/glossary"'];
describe("shell", () => {
  for (const role of ["admin", "jfc", "jfc_readonly", "coordinator", "owner", "ecosystem", "user", "voicera"]) for (const p of ["/", "/campaigns", "/review", "/user-level-analysis", "/launch"]) it(`${role} ${p} old layout, no links to removed pages`, () => {
    const html = render(role, "someone@example.org", p);
    for (const l of PILOT_LINKS) expect(html, l).not.toContain(l);
    expect(html).toContain("page");
    expect(html).not.toContain("max-w-[1440px]");
  });
  it("only the pilot login gets the Results link", () => {
    const pilot = render("admin", "gaurav.khandelwal@ekstepplus.org", "/results");
    expect(pilot).toContain('href="/results"');
    for (const l of ['href="/campaigns"', 'href="/review"', 'href="/launch"', 'href="/settings"', 'href="/atlas"']) expect(pilot, l).not.toContain(l);
    expect(render("admin", "a@b.org", "/")).not.toContain('href="/results"');
    expect(pilot).toContain('href="/results/users"');
    expect(pilot).toContain('href="/user-level-analysis"');
    expect(pilot).not.toContain("QR attribution"); // the same page under its old name
    for (const r of ["admin", "samadhan"]) expect(render(r, "a@b.org", "/user-level-analysis"), r).not.toContain('href="/results/users"');
    expect(pilot).toContain("/brand/blue-dots-logo-dark.png");
    expect(render("admin", "a@b.org", "/")).not.toContain("blue-dots-logo");
  });
  it("other admin still has the old menu items", () => { const html = render("admin", "a@b.org", "/campaigns"); for (const l of ['href="/campaigns"', 'href="/review"', 'href="/launch"', 'href="/settings"', 'href="/user-level-analysis"']) expect(html, l).toContain(l); expect(html).toContain("Campaign Overview"); });
  it("Samadhan sees My Bluedots only, no campaign pages", () => {
    const html = render("samadhan", "samadhan@example.org", "/user-level-analysis");
    expect(html).not.toContain("Campaign Overview");
    for (const l of ['href="/campaigns"', 'href="/review"']) expect(html, l).not.toContain(l);
    expect(html).toContain('href="/user-level-analysis"');
    // Samadhan manages its own logins; nobody else gets the link.
    expect(html).toContain('href="/users"');
    for (const r of ["admin", "hhh", "jfc", "user"]) expect(render(r, "x@example.org", "/user-level-analysis"), r).not.toContain('href="/users"');
    // One page that is not split by program, so no KKB / DKB buttons.
    expect(html).not.toContain("Select program");
    expect(render("hhh", "hhh@example.org", "/user-level-analysis")).toContain("Select program");
    expect(render("hhh", "hhh@example.org", "/campaigns")).toContain("Campaign Overview");
  });
  it("every login has the light and dark switch, except on ATLAS, which is always dark", () => {
    for (const [role, email] of [["admin", "a@b.org"], ["samadhan", "samadhan@example.org"], ["user", "u@b.org"], ["admin", "gaurav.khandelwal@ekstepplus.org"]]) expect(render(role, email, "/user-level-analysis"), role).toContain('aria-label="Dark mode"');
    expect(render("admin", "a@b.org", "/atlas")).not.toContain('aria-label="Dark mode"');
  });
  it("JFC does not see launch links", () => {
    expect(render("jfc", "jfc@example.org", "/campaigns")).not.toContain('href="/launch"');
  });
  it("explanations only inside the pilot context", () => {
    const el = (v: boolean) => renderToString(<ExplainContext.Provider value={v}><MetricCard term="pickup-rate" value={5} /><PageHeader title="T" purpose="PURPOSE" sources={["raya"]} legacy={<h1>OLD</h1>} /><TermLabel id="pickup-rate" /></ExplainContext.Provider>);
    const off = el(false), on = el(true);
    expect(off).not.toContain("PURPOSE"); expect(off).toContain("OLD"); expect(off).not.toContain("What &quot;"); expect(off).not.toContain("Raya calls");
    expect(on).toContain("PURPOSE"); expect(on).not.toContain("OLD"); expect(on).toContain("What &quot;");
  });
});
