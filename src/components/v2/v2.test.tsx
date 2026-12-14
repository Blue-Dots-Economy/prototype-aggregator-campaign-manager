import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { Stat } from "./Stat";
import { FreshnessChip } from "./FreshnessChip";

describe("Stat", () => {
  it("shows rate changes in points", () => {
    expect(renderToString(<Stat label="Answered" value={0.42} previous={0.38} kind="rate" source="raya" />)).toContain("+4.0 pts");
  });
  it("marks thin samples", () => {
    expect(renderToString(<Stat label="Applied" value={5} previous={3} kind="count" n={12} source="raya" />)).toContain("thin (n=12)");
  });
  it("says Not reported for a missing value", () => {
    expect(renderToString(<Stat label="Applied" value={null} kind="count" source="raya" />)).toContain("Not reported");
  });
  it("says new when the previous value was 0", () => {
    const html = renderToString(<Stat label="Applied" value={7} previous={0} kind="count" source="raya" />);
    expect(html).toContain("new");
    expect(html).not.toContain("100%");
  });
});

describe("FreshnessChip", () => {
  it("names the sources and flags a source never synced", () => {
    const html = renderToString(<FreshnessChip sources={[{ label: "Raya calls", at: "2026-12-15T08:35:00Z" }, { label: "Master sheet", at: null }]} />);
    expect(html).toContain("14:05 IST");
    expect(html).toContain("Raya calls");
    expect(html).toContain("never synced");
  });
});
