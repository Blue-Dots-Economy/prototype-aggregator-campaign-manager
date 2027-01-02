import { KpiCard, KpiStrip } from "./ui";
import { fmtInt, plural } from "./format";
import { instanceOf, STATE_NAME, type MarketData } from "./datasets";
import { ageSuffix, demandField, fmt1 } from "./lib/logic";
import type { MarketView } from "./view";
import { demandWord, rateLabel } from "./view";

/** The district in four numbers: the rate, seekers, demand and how much of it could be placed. */
export function MarketKpis({ data, mv }: { data: MarketData; mv: MarketView }) {
  const { result: r, view, role } = mv;
  const fresh = r.markets.reduce((s, m) => s + (m[demandField(view.measure, "30d")] || 0), 0);
  const inst = instanceOf(view.district);
  const state = STATE_NAME[inst];
  // district "" = the whole state's row (old stored results have none: no note then).
  const cov = (kind: "Seekers" | "Job postings", district: string) =>
    data.coverage.find((c) => c.district === district && c.kind === kind && c.instance === inst);
  const stateSeekers = cov("Seekers", "");
  const statePosts = cov("Job postings", "");
  const unplaced = (c?: { no_location: number; default_point: number }) =>
    c ? (c.no_location || 0) + (c.default_point || 0) : 0;
  const word = demandWord(view);
  return (
    <>
      <KpiStrip>
        <KpiCard
          size="fact"
          label={role ? `${rateLabel(view)} · ${role}` : rateLabel(view)}
          value={r.seekers ? fmt1(r.rate) : "–"}
          footnote={`${word} per 100 seekers across ${view.district}`}
        />
        <KpiCard
          size="fact"
          label="Seekers on the map"
          value={fmtInt(r.seekers)}
          footnote={
            role
              ? "in this kind of work"
              : stateSeekers
                ? `of ${fmtInt(stateSeekers.total_live)} live profiles in the ${state} project`
                : undefined
          }
        />
        <KpiCard
          size="fact"
          label={(view.measure === "openings" ? "Openings" : "Postings") + ageSuffix(view.age)}
          value={fmtInt(r.demand)}
          footnote={
            view.age === "all"
              ? `${fmtInt(fresh)} added in the last 30 days${view.measure === "openings" ? ". Number stated on each post, 1 if none, at most 50" : ""}`
              : `added in the last 30 days${view.measure === "openings" ? ". Number stated on each post, 1 if none, at most 50" : ""}`
          }
        />
        <KpiCard
          size="fact"
          label="Profiles with a usable location"
          value={stateSeekers ? `${fmt1(stateSeekers.usable_pct)}%` : "–"}
          footnote={`across ${state}: share of live profiles that can be placed on the map`}
        />
      </KpiStrip>
      {(stateSeekers || statePosts) && (
        <p className="text-sm text-muted-foreground">
          {plural(unplaced(statePosts), "live posting")} and {plural(unplaced(stateSeekers), "seeker")} in{" "}
          {state} have no usable location and are not on the map.
          {(statePosts?.outside_district || stateSeekers?.outside_district)
            ? ` ${plural(statePosts?.outside_district ?? 0, "posting")} and ${plural(stateSeekers?.outside_district ?? 0, "seeker")} are placed outside the districts shown. `
            : " "}
          Many of the pins that are shown mark where people signed up, not where they live.
        </p>
      )}
    </>
  );
}
