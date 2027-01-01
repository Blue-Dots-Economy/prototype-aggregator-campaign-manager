// Audit (1 Jan 2027): rows that exist only for job posts ("Location not known", a district with jobs and no coordinator) stay off the Job seekers tab.
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { emptyArm } from "@/lib/district-extras.model";

const arm = () => { const a = emptyArm(); Object.assign(a.seekers, { signedUp: 30, live: 10 }); Object.assign(a.employers, { joined: 4 }); return a; };
const posts = { ...emptyArm().posts, total: 5, live: 5, periodLive: 5, periodOpenings: 50, openings: 50 };
const extras = { arms: { c1: arm() }, qrArms: { c1: { "no-qr:voice": arm() } }, qrs: [], qrStats: {}, coordDistricts: { c1: "Ghaziabad" }, readAt: 0, topJobs: [],
  areaPosts: { Ghaziabad: { c1: { "no-qr:voice": posts } }, Kanpur: { c1: { "no-qr:voice": posts } }, unknown: { c1: { "no-qr:voice": posts } } } };
vi.mock("./live-rollup", () => ({ useLiveRollup: () => ({ orgs: [{ id: "o1", name: "Org one", coordinators: [{ id: "c1", name: "Coord one" }] }], loading: false, available: true, isError: false, error: null, refresh: () => {}, retry: () => {} }) }));
vi.mock("@tanstack/react-start", async (orig) => ({ ...(await orig<object>()), useServerFn: () => async () => ({}) }));
vi.mock("@tanstack/react-query", async (orig) => ({ ...(await orig<object>()), useQuery: ({ queryKey }: { queryKey: unknown[] }) => ({ data: queryKey[0] === "district-extras" ? extras : undefined, isPending: false, isError: false, isFetching: false, isPlaceholderData: false, refetch: () => {} }) }));
import { UnifiedBluedots } from "./UnifiedBluedots";

const render = (search: string) => {
  vi.stubGlobal("window", { location: { search, pathname: "/", hash: "" }, sessionStorage: { getItem: () => null }, localStorage: { getItem: () => null } });
  return renderToString(<UnifiedBluedots district="Ghaziabad" />);
};
afterEach(() => vi.unstubAllGlobals());

describe("rows with job numbers only", () => {
  it("show on the Jobs tab by district", () => {
    const html = render("?period=all");
    expect(html).toContain("Location not known");
    expect(html).toContain(">Kanpur<");
  });
  it("do not show on the Job seekers tab", () => {
    const html = render("?period=all&show=seekers");
    expect(html).toContain("Joined and live now");
    expect(html).not.toContain("Location not known");
    expect(html).not.toContain(">Kanpur<");
  });
  it("in a picked district, an organisation from elsewhere shows for its jobs there, not on the Job seekers tab", () => {
    expect(render("?period=all&area=Kanpur")).toContain(">Org one<");
    expect(render("?period=all&area=Kanpur&show=seekers")).not.toContain(">Org one<");
  });
});
