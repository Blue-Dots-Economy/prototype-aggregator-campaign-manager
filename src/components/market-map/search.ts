import type { Age, District, Measure } from "./lib/logic";
import { DISTRICTS } from "./districts";

/** Market map view in the URL: ?district=Hubli-Dharwad&measure=openings&age=30d&market=HDW-05&role=... */
export interface MarketSearch {
  district: District;
  measure: Measure;
  age: Age;
  market: string;
  role: string; // role family from families.csv, "" = all roles
}

export function validateMarketSearch(q: Record<string, unknown>): MarketSearch {
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 120) : "");
  return {
    district: DISTRICTS.find((d) => d === q.district) ?? "Ghaziabad",
    measure: q.measure === "openings" ? "openings" : "postings",
    // The page offers All live and Last 30 days; logic.ts still supports "recent" (180 days).
    age: q.age === "30d" ? "30d" : "all",
    market: str(q.market),
    role: str(q.role),
  };
}
