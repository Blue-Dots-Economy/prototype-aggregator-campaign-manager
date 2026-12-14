// Non-pilot logins must see the pre-redesign wording and cards; the pilot sees the new ones.
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { ExplainContext } from "@/components/explain/ExplainContext";
import { MetricCard } from "@/components/metrics/MetricCard";
import { SeekersTab } from "@/components/ecosystem/SeekersTab";

const as = (pilot: boolean, el: React.ReactNode) => renderToString(<ExplainContext.Provider value={pilot}>{el}</ExplainContext.Provider>);

describe("legacy wording for non-pilot logins", () => {
  it("MetricCard uses legacyLabel only for non-pilot", () => {
    const card = <MetricCard term="kkb-high-intent" legacyLabel="High Intent Seekers" value={5} />;
    expect(as(false, card)).toContain("High Intent Seekers");
    expect(as(true, card)).toContain("High-intent calls");
    expect(as(true, card)).not.toContain("High Intent Seekers");
  });
  it("Ecosystem seeker cards keep old sub lines for non-pilot only", () => {
    const tab = <SeekersTab jobs={[]} counts={{ profiles: 100, accounts: 50, orgs: 10 }} />;
    expect(as(false, tab)).toContain("seeker profiles created");
    expect(as(true, tab)).not.toContain("seeker profiles created");
  });
});
