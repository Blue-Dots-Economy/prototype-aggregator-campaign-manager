// The Excel report holds every number the People & Jobs page shows: the cards, what is under them, Top jobs and the zones.
import { writeFileSync } from "node:fs";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { TooltipProvider } from "@/components/ui/tooltip";
import { byWay, emptyArm, sumArms } from "@/lib/district-extras.model";
import { xlsxFiles } from "@/lib/xlsx";
import { Headline, topGapText, TopJobsSection, WaysTable, zoneGapText } from "./BluedotsSections";
import { buildReport } from "./bluedots-report";
import { reportSide } from "./UnifiedBluedots";

// Every count is different, so one number cannot stand in for another.
const arm = (k: number) => {
  const a = emptyArm();
  Object.assign(a.seekers, { signedUp: 9001 * k, started: 7013 * k, live: 6007 * k, usable: 3011 * k, applied: 1009 * k });
  Object.assign(a.employers, { joined: 811 * k, withLiveJob: 503 * k });
  Object.assign(a.posts, { periodLive: 1301 * k, periodOpenings: 8009 * k, periodMin: 401 * k, openings: 9239 * k });
  a.open.livePeople = 9511 * k;
  return a;
};
const total = arm(1), prev = arm(0.5), unlinked = arm(0.1);
for (const a of [prev, unlinked]) { a.seekers.signedUp = Math.round(a.seekers.signedUp); a.seekers.live = Math.round(a.seekers.live); a.employers.joined = Math.round(a.employers.joined); }
const role = (name: string, vacancies: number, seekers: number) => ({ role: name, vacancies, msmes: vacancies - 2, seekers, names: [name] });
const top = [role("Tailor", 641, 97), role("Helper", 23, 733)], zoneTop = { Loni: [role("Packer", 71, 31)], Vaishali: [role("Driver", 43, 19)] };
const zones = [{ zone: "Loni", liveProfiles: 311, livePosts: 53, openings: 211 }, { zone: "Vaishali", liveProfiles: 127, livePosts: 29, openings: 83 }];
const gap = { noRole: 1997, smaller: 467, smallerRoles: 57, seekersNoRole: 389 };
total.seekers.fields.total = 6101;
const zoneGap = zoneGapText(total, zones);

const ways = byWay({ q1: arm(3), "no-qr:voice": arm(5), "no-qr:self": arm(7) }), split = { qr: ways[0].c, rest: sumArms(ways.slice(1).map((w) => w.c)) };
const sheets = buildReport({
  title: "People & Jobs", scope: "Ghaziabad", period: "Last 15 days", level: "Organisation", covers: [["Area", "Ghaziabad"]], days: 15, notes: [topGapText(gap)!, zoneGap!],
  sides: (["provider", "seeker"] as const).map((v) => reportSide(v, total, prev, unlinked, [{ name: "Org one", c: total, split }], split, ways)), top, zones: { rows: zones, top: zoneTop },
});
const inReport = new Set(sheets.flatMap((s) => s.rows.flatMap((r) => r.cells.flatMap((c) => (typeof c.v === "number" ? [Math.abs(c.v)] : c.s === "note" ? (String(c.v).match(/\d[\d,]*/g) ?? []).map((x) => Number(x.replace(/,/g, ""))) : [])))));
/** The numbers a person reads on the screen: no hover text, no %, no "15 days". */
const onPage = (node: ReactNode) => (renderToString(<TooltipProvider>{node}</TooltipProvider>).replace(/<!-- -->/g, "").replace(/<[^>]+>|&#x27;/g, " ").replace(/the 15 days before/g, "").match(/\d[\d,]*(?![\d,]*%)/g) ?? []).map((x) => Number(x.replace(/,/g, "")));

describe("the report has every number on the page", () => {
  if (process.env.SHEETS) writeFileSync(process.env.SHEETS, JSON.stringify(xlsxFiles(sheets)));
  it.each(["provider", "seeker"] as const)("cards: %s", (view) => {
    const open = view === "provider" ? total.posts.openings : total.open.livePeople;
    const numbers = onPage(<Headline view={view} total={total} prev={prev} days={15} unlinked={unlinked} failed={false} today={<b>{open}</b>} />);
    expect(numbers.length).toBeGreaterThan(5);
    expect(numbers.filter((n) => !inReport.has(n))).toEqual([]);
  });
  it.each(["provider", "seeker"] as const)("how they joined, and through QR or not: %s", (view) => {
    const numbers = onPage(<WaysTable ways={ways} view={view} open={() => () => {}} />);
    expect(numbers.length).toBe(9);
    expect(numbers.filter((n) => !inReport.has(n))).toEqual([]);
    const row = sheets.find((s) => s.name === (view === "provider" ? "Jobs" : "Job seekers"))!.rows.find((r) => r.cells[0]?.v === "Org one")!.cells.map((c) => c.v);
    const of = (c: typeof total) => view === "provider" ? c.posts.periodOpenings : c.seekers.live;
    expect(row).toEqual(expect.arrayContaining([of(split.qr), of(split.rest)]));
  });
  it("Top jobs, and Ghaziabad by zone with its total", () => {
    const numbers = onPage(<TopJobsSection data={top} gap={gap} zoneGap={zoneGap} zones={zones} zoneTop={zoneTop} showZones loading={false} error={false} retry={() => {}} periodLabel="Last 15 days" />).filter((n) => n !== 15);
    expect(numbers.length).toBeGreaterThan(10);
    expect(numbers.filter((n) => !inReport.has(n))).toEqual([]);
    // What the tables leave out is on the page: 6101 profiles and 1301 posts, less the zones' own.
    expect(numbers).toEqual(expect.arrayContaining([1997, 467, 57, 389, 6101 - 438, 1301 - 82]));
  });
  it("each zone's top jobs", () => {
    const s = sheets.find((x) => x.name === "Top jobs by zone")!;
    expect(s.rows.slice(4).map((r) => r.cells.map((c) => c.v))).toEqual([["Loni", "Packer", 71, 69, 31], ["Vaishali", "Driver", 43, 41, 19]]);
  });
  it("leaves the zone sheets out for other areas", () => {
    expect(buildReport({ title: "t", scope: "Lucknow", period: "p", level: "Organisation", covers: [], days: null, notes: [], sides: [], top }).map((s) => s.name)).toEqual(["Report", "Top jobs"]);
  });
});
