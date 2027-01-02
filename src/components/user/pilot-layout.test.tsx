// Results pilot login: answer first, four tiles, job roles, then More detail; no tabs.
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { emptyArm } from "@/lib/district-extras.model";

const arm = (k: number) => {
  const a = emptyArm();
  Object.assign(a.seekers, { signedUp: 300 * k, started: 200 * k, live: 150 * k, usable: 90 * k });
  Object.assign(a.employers, { joined: 20 * k, withLiveJob: 12 * k });
  Object.assign(a.posts, { periodLive: 30 * k, periodOpenings: 1200 * k, periodMin: 11 * k, openings: 5000 * k, live: 80 * k });
  a.open.livePeople = 900 * k;
  return a;
};
const jobs = [["Tailor", 40, 25], ["Machine operator", 31, 12], ["Helper", 22, 34], ["Packer", 9, 18]].map(([role, vacancies, seekers]) => ({ role, vacancies, msmes: 7, seekers, names: [role] }));
const extras = { arms: { c1: arm(3), c2: arm(1) }, qrArms: {}, qrs: [], qrStats: {}, coordDistricts: { c1: "Ghaziabad", c2: "Lucknow" }, readAt: 0, topJobs: jobs };
vi.mock("./live-rollup", () => ({ useLiveRollup: () => ({ orgs: [{ id: "o1", name: "Org one", coordinators: [{ id: "c1", name: "Coord one" }] }, { id: "o2", name: "Org two", coordinators: [{ id: "c2", name: "Coord two" }] }, { id: "o3", name: "Org with nothing", coordinators: [{ id: "c3", name: "Coord three" }] }], loading: false, available: true, isError: false, error: null, refresh: () => {}, retry: () => {} }) }));
vi.mock("@tanstack/react-start", async (orig) => ({ ...(await orig<object>()), useServerFn: () => async () => ({}) }));
vi.mock("@tanstack/react-query", async (orig) => ({ ...(await orig<object>()), useQuery: ({ queryKey }: { queryKey: unknown[] }) => ({ data: queryKey[0] === "district-extras" ? extras : undefined, isPending: false, isError: false, isFetching: false, isPlaceholderData: false, refetch: () => {} }) }));
vi.mock("@/auth/context", () => ({ useAuth: () => ({ session: null }) }));
import { UnifiedBluedots } from "./UnifiedBluedots";
const pilot = () => renderToString(<UnifiedBluedots district="Ghaziabad" layout="pilot" />);
const atUrl = (search: string, getItem: (k: string) => string | null = () => null) => vi.stubGlobal("window", { location: { search, pathname: "/user-level-analysis", hash: "" }, sessionStorage: { getItem, setItem: () => {} }, history: { replaceState: () => {}, pushState: () => {} } });
afterEach(() => vi.unstubAllGlobals());
// The More detail button tag alone, so its aria-expanded is checked and no other control's.
const moreBtn = (html: string) => html.match(/<button(?:(?!<button).)*?More detail<\/button>/)?.[0] ?? "";

describe("People & Jobs, pilot layout", () => {
  it("pilot: header, tiles, roles, More detail, no tabs", () => {
    const html = pilot();
    for (const t of ["How many people and jobs joined", "Job seekers joined", "MSMEs joined", "Vacancies", "Job roles", "More detail", "Download report"]) expect(html).toContain(t);
    expect(html).not.toContain('role="tablist"');
  });
  it("pilot: Joined through is never greyed out", () => {
    const html = pilot();
    expect(html).toContain("Joined through");
    expect(html).not.toContain("Job seekers only");
  });
  it("pilot: at-a-glance sentences with exact numbers", () => {
    const html = pilot();
    expect(html).toContain("1,200 job seekers joined and 600 of them are live now.");
  });
  it("pilot: no Organisation or Coordinator menu until one is picked", () => {
    const html = pilot();
    expect(html).not.toContain('aria-label="Organisation: All"');
    expect(html).not.toContain('aria-label="Coordinator: All"');
  });
  it("pilot: a picked organisation shows as a chip that removes it", () => {
    atUrl("?org=o1");
    const html = pilot();
    expect(html).toContain('aria-label="Remove Organisation: Org one"');
  });
  it("pilot: blocked storage does not break the page", () => {
    atUrl("", () => { throw new Error("SecurityError"); });
    expect(() => pilot()).not.toThrow();
  });
  it("pilot: filters with no records show the empty state with Clear filters", () => {
    atUrl("?area=Nowhere&org=o3");
    const html = pilot();
    expect(html).toContain("Clear filters");
  });
  it("pilot: More detail stays closed after the user closed it, even with show=seekers", () => {
    atUrl("?show=seekers", k => (k === "pj-pilot-more" ? "0" : null));
    expect(moreBtn(pilot())).toContain('aria-expanded="false"');
  });
  it("pilot: a shared show=seekers link opens More detail", () => {
    atUrl("?show=seekers");
    expect(moreBtn(pilot())).toContain('aria-expanded="true"');
  });
  it("pilot: More detail is a heading for screen readers", () => {
    expect(pilot()).toMatch(/<h2[^>]*><button[^>]*>.*?More detail<\/button><\/h2>/);
  });
});
