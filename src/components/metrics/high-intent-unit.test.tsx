import { expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { ExplainContext } from "@/components/explain/ExplainContext";
import { KkbOverviewMetrics, type KkbMetrics } from "./program-overviews";

const m = { totalCalls: 1000, answeredCalls: 400, unansweredCalls: 600, productiveCalls: 200, seekers: 900, answeredSeekers: 350, highIntentCalls: 77, highIntentSeekers: 60, applicationsSubmitted: 5, applicationsBlocked: 1 } as KkbMetrics;

it.each([true, false])("the high-intent card names people, because it counts people (explain %s)", (explain) => {
  const html = renderToString(<ExplainContext.Provider value={explain}><KkbOverviewMetrics m={m} /></ExplainContext.Provider>);
  expect(html).toContain("High-intent seekers");
  expect(html).not.toContain("High-intent calls");
});
