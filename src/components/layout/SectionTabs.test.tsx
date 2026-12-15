// The pilot's tab strip: related pages of the current sidebar group, as real links.
import { describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const auth = vi.hoisted(() => ({ session: null as null | { role: string; email: string } }));
const path = vi.hoisted(() => ({ p: "/" }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: { children: unknown; to: string }) => <a href={to} {...rest}>{children as never}</a>,
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) => select({ location: { pathname: path.p } }),
  useNavigate: () => () => {},
}));
vi.mock("@tanstack/react-start", async (orig) => ({ ...(await orig<object>()), useServerFn: () => async () => ({ ok: true, rows: [] }) }));
vi.mock("@/auth/context", () => ({ useAuth: () => ({ session: auth.session, logout: () => {}, isAuthenticated: true, hydrated: true }) }));
vi.mock("@/programs/context", () => ({ useProgram: () => ({ config: { id: "kkb", label: "KKB", name: "KKB" }, programId: "kkb", setProgramId: () => {} }) }));
import { SectionTabs } from "./SectionTabs";
import { NavList } from "./NavList";

const PILOT = "gaurav.khandelwal@ekstepplus.org";
const wrap = (el: ReactElement) => renderToString(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>);
const render = (p: string, email = PILOT, role = "admin") => { auth.session = { role, email }; path.p = p; return wrap(<SectionTabs />); };
const links = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

describe("SectionTabs", () => {
  it("at /review the pilot sees the Bots group tabs with Call Checker current", () => {
    const html = render("/review");
    expect(links(html)).toEqual(["/bots", "/review", "/bot-doctor"]);
    expect(html).toMatch(/href="\/review"[^>]*aria-current="page"/);
    expect(html).toContain("Bots pages");
  });
  it("renders nothing on My Bluedots (no tabs)", () => {
    expect(render("/user-level-analysis")).toBe("");
  });
  it("renders nothing for other logins", () => {
    expect(render("/review", "someone@example.org")).toBe("");
  });
  it("Campaigns strip carries the concurrency chip", () => {
    expect(render("/campaigns")).toContain("Concurrency");
    expect(render("/bots")).not.toContain("Concurrency");
  });
});

describe("pilot NavList (sidebar and mobile drawer share it)", () => {
  const nav = (p: string) => { auth.session = { role: "admin", email: PILOT }; path.p = p; return wrap(<NavList />); };
  it("lists exactly the 5 links", () => {
    expect(links(nav("/home"))).toEqual(["/home", "/campaigns", "/user-level-analysis", "/bots", "/settings"]);
  });
  it("highlights Bots while on Bot Doctor", () => {
    expect(nav("/bot-doctor")).toMatch(/href="\/bots"[^>]*aria-current="page"/);
  });
});
