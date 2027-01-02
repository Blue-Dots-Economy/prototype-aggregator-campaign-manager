// What both market-map pages compute from the data and the URL: the district result (all roles
// and, when a role is picked, that role's), the role options, and how to show a call.
import { useMemo } from "react";
import type { Tone } from "./ui";
import type { MarketData } from "./datasets";
import { familyMarkets, familyTotals, NO_ROLE } from "./lib/families";
import { callLabel, computeDistrict, type Call, type DistrictResult, type View } from "./lib/logic";
import type { MarketSearch } from "./search";

export interface MarketView {
  view: View;
  /** All roles: the district numbers the summary and market pages describe. */
  base: DistrictResult;
  /** The picked role's numbers (same as base without a role). Drives the map and the ranking. */
  result: DistrictResult;
  role: string;
  roleOptions: string[];
}

export function useMarketView(data: MarketData | undefined, s: MarketSearch): MarketView | null {
  return useMemo(() => {
    if (!data) return null;
    const view: View = { district: s.district, measure: s.measure, age: s.age };
    const base = computeDistrict(data.markets, data.cells, view);
    const fams = data.families;
    // Unknown roles (stale links) fall back to all roles.
    const role = fams?.some((f) => f.district === s.district && f.family === s.role) ? s.role : "";
    const result =
      role && fams ? computeDistrict(familyMarkets(data.markets, fams, role), null, view) : base;
    const totals = fams
      ? familyTotals(fams, view).sort((a, b) => b.seekers + b.demand - (a.seekers + a.demand))
      : [];
    // Real kinds of work first; "Open to anything" and the like at the end.
    const roleOptions = [
      ...totals.filter((t) => !NO_ROLE.has(t.family)),
      ...totals.filter((t) => NO_ROLE.has(t.family)),
    ].map((t) => t.family);
    return { view, base, result, role, roleOptions };
  }, [data, s.district, s.measure, s.age, s.role]);
}

export const callTone = (c: Call): Tone =>
  c === "Demand hotspot" ? "success" : c === "Supply pocket" ? "danger" : "neutral";

/** Plain words for a call, as the badges and tables show it. */
export const callText = (c: Call) =>
  c === "Demand hotspot"
    ? "Well above district"
    : c === "Supply pocket"
      ? "Well below district"
      : c === "Thin data"
        ? "Under 30 seekers"
        : callLabel(c);

/** One name for the rate on every screen: "Postings per 100 seekers" or "Openings per 100 seekers". */
export const rateLabel = (v: View) => `${v.measure === "openings" ? "Openings" : "Postings"} per 100 seekers`;

export const demandWord = (v: View, plural = true) =>
  v.measure === "openings" ? (plural ? "openings" : "opening") : plural ? "postings" : "posting";
