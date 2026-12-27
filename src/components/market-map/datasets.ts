// Shapes of the market map's data, as src/lib/market-map.model.ts works it out.
import type { CellRow, CoverageRow as DistrictCoverage, District, MarketRow } from "./lib/logic";
import { CENTRES, DISTRICTS } from "./markets";
import type { FlowRow } from "./lib/flows";
import type { EmployerRow, FamilyRow, PoolRow } from "./lib/families";

/** One row per district and kind (real pins inside the outline), plus one per instance and kind (district ""). */
export type CoverageRow = Omit<DistrictCoverage, "district"> & {
  district: District | "";
  instance: Instance;
};

export interface MarketData {
  markets: MarketRow[];
  coverage: CoverageRow[];
  cells: CellRow[];
  flows: FlowRow[];
  families: FamilyRow[];
  pool: PoolRow[];
  employers: EmployerRow[];
  computedAt: string; // ISO time the numbers were worked out
  // ISO creation time of the newest live blue dot, per instance.
  newest: Partial<Record<Instance, string>>;
}

export type Instance = "UP" | "KA";
/** Blue Dots keeps Hubli-Dharwad in the KA instance; every other district is in UP. */
export const instanceOf = (district: string): Instance =>
  district === "Hubli-Dharwad" ? "KA" : "UP";
export const STATE_NAME: Record<Instance, string> = { UP: "Uttar Pradesh", KA: "Karnataka" };

/** How fresh the source is for this district: its own instance's newest blue dot. */
export function newestFor(newest: MarketData["newest"], district: District): string | null {
  return newest[instanceOf(district)] ?? null;
}

/** The counts only hold markets with at least one item; add the empty ones so every market on the map is listed with 0. */
export function withEmptyMarkets(rows: MarketRow[]): MarketRow[] {
  const have = new Set(rows.map((r) => r.market_id));
  const empty = CENTRES.filter((c) => !have.has(c.market_id)).map((c) => ({
    district: DISTRICTS.find((d) => d === c.district)!,
    market_id: c.market_id,
    market: c.market,
    localities: c.localities,
    lat: c.lat,
    lng: c.lng,
    radius_km: c.radius_km,
    seekers: 0,
    postings: 0,
    postings_recent: 0,
    openings: 0,
    openings_recent: 0,
    postings_30d: 0,
    openings_30d: 0,
  }));
  return [...rows, ...empty];
}
