import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Panel } from "./ui";
import { StatusBadge, type Tone } from "./ui";
import { fmtInt, plural } from "./format";
import { demandField, fmt1, showPileWarning } from "./lib/logic";
import type { MarketSearch } from "./search";
import { demandWord, type MarketView } from "./view";
import { MarketLink } from "./MarketLink";

type Point = { key: string; tone: Tone; label: string; body: ReactNode };

/** What stands out: where jobs wait for people, where people wait for jobs, and what to doubt. */
export function WhereToAct({ mv, search, fill }: { mv: MarketView; search: MarketSearch; fill?: boolean }) {
  const { result: r, view } = mv;
  const word = demandWord(view);
  const link = (id: string, name: string) => (
    <MarketLink id={id} search={search} className="font-semibold text-brand-navy hover:underline">
      {name}
    </MarketLink>
  );
  const points: Point[] = [];
  // Only a market above the district rate: the top-ranked one can sit at or below it.
  if (r.top && r.top.index > 1)
    points.push({
      key: "top",
      tone: "success",
      label: "Most jobs per seeker",
      body: (
        <>
          {link(r.top.market_id, r.top.market)} has {fmt1(r.top.rate)} {word} per 100 seekers,{" "}
          {fmt1(r.top.index)}× the district.
        </>
      ),
    });
  if (r.pocket)
    points.push({
      key: "pocket",
      tone: "danger",
      label: "Many seekers, few jobs",
      body: (
        <>
          {link(r.pocket.market_id, r.pocket.market)} has {plural(r.pocket.seekers, "seeker")} and
          only {fmtInt(r.pocket.demand)} {demandWord(view, r.pocket.demand !== 1)}, half the district rate or less.
        </>
      ),
    });
  for (const m of r.markets.filter((x) => !x.isRest && showPileWarning(x)))
    points.push({
      key: `pile-${m.market_id}`,
      tone: "warning",
      label: "Seekers on one spot",
      body: (
        <>
          {fmt1(m.pile!)}% of {link(m.market_id, m.market)}'s seekers sit on one 1 km spot, likely a
          signup camp or college.
        </>
      ),
    });
  if (view.age === "all") {
    const fresh = r.markets.reduce((s, m) => s + (m[demandField(view.measure, "30d")] || 0), 0);
    const share = r.demand ? (100 * fresh) / r.demand : 0;
    if (r.demand && share < 25)
      points.push({
        key: "fresh",
        tone: "warning",
        label: "Old demand",
        body: (
          <>
            Only {fmt1(share)}% of these {word} are from the last 30 days; many may already be
            filled.
          </>
        ),
      });
  }

  return (
    <Panel
      className={fill ? "flex max-h-[30%] min-h-0 shrink-0 flex-col" : undefined}
      title="What stands out"
      description={`${view.district}${mv.role ? ` · ${mv.role} only` : ""}, as the numbers stand now`}
    >
      {points.length ? (
        // Scrolls inside the panel, so a long list never stretches the page.
        <ul className={cn("grid gap-2 overflow-y-auto pr-1", fill ? "min-h-0 flex-1" : "max-h-96")}>
          {points.map((p) => (
            <li key={p.key} className="space-y-1 rounded-lg border bg-muted/30 p-3">
              <StatusBadge tone={p.tone}>{p.label}</StatusBadge>
              <p className="text-sm leading-snug text-foreground">{p.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          Every market is near the district rate or has too few seekers to call.
        </p>
      )}
    </Panel>
  );
}
