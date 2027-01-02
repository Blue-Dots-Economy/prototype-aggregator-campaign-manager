import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { KpiTile } from "./KpiStrip";

describe("KpiTile delta", () => {
  it("renders text delta with tone", () => {
    const html = renderToString(<KpiTile label="A" value="5" info="i" deltaText="3 more than the 15 days before" deltaTone="up" />);
    expect(html).toContain("3 more than the 15 days before");
    expect(html).toContain("text-emerald-600");
  });
  it("falling text delta is red", () => {
    const html = renderToString(<KpiTile label="A" value="5" info="i" deltaText="3 fewer than the 15 days before" deltaTone="down" />);
    expect(html).toContain("text-red-600");
  });
  it("percent delta unchanged", () => {
    expect(renderToString(<KpiTile label="A" value="5" info="i" delta={12.5} />)).toContain("+12.5%");
  });
});
