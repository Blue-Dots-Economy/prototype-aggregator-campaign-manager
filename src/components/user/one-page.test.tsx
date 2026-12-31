// Every login: one filter row, then three tabs (Jobs, Job seekers, Top jobs), and one Download report on top.
import { writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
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
const jobs = [["Tailor", 40, 25], ["Machine operator", 31, 12], ["Helper", 22, 34], ["Packer", 9, 18]].map(([role, vacancies, seekers]) => ({ role, vacancies, seekers, names: [role] }));
const extras = { arms: { c1: arm(3), c2: arm(1) }, qrArms: {}, qrs: [], qrFields: {}, coordDistricts: { c1: "Ghaziabad", c2: "Lucknow" }, readAt: 0, topJobs: { period: jobs, open: jobs } };
vi.mock("./live-rollup", () => ({ useLiveRollup: () => ({ orgs: [{ id: "o1", name: "Org one", coordinators: [{ id: "c1", name: "Coord one" }] }, { id: "o2", name: "Org two", coordinators: [{ id: "c2", name: "Coord two" }] }], loading: false, available: true, isError: false, error: null, refresh: () => {}, retry: () => {} }) }));
vi.mock("@tanstack/react-start", async (orig) => ({ ...(await orig<object>()), useServerFn: () => async () => ({}) }));
vi.mock("@tanstack/react-query", async (orig) => ({ ...(await orig<object>()), useQuery: ({ queryKey }: { queryKey: unknown[] }) => ({ data: queryKey[0] === "district-extras" ? extras : undefined, isPending: false, isError: false, isFetching: false, isPlaceholderData: false, refetch: () => {} }) }));
import { UnifiedBluedots } from "./UnifiedBluedots";

describe("My Blue Dots layout", () => {
  it("every login: filters above the Jobs, Job seekers and Top jobs tabs, Download report on top", () => {
    const html = renderToString(<UnifiedBluedots district="Ghaziabad" />);
    if (process.env.SHOT) writeFileSync(process.env.SHOT, html);
    expect(html).toContain('role="tablist"');
    for (const t of [">Jobs<", ">Job seekers<", ">Top jobs<"]) expect(html).toContain(t);
    expect(html.indexOf("Download report")).toBeGreaterThan(-1);
    expect(html.indexOf("Download report")).toBeLessThan(html.indexOf('role="tablist"'));
    expect(html.indexOf("Joined through")).toBeGreaterThan(-1);
    expect(html.indexOf("Joined through")).toBeLessThan(html.indexOf('role="tablist"'));
    expect(html).toContain("MSMEs joined");
    expect(html).not.toContain("Job seekers joined");
  });
});
