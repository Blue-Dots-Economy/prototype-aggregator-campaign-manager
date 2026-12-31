import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TopJobsSection } from "./BluedotsSections";

const render = (n: ReactNode) => renderToString(<TooltipProvider>{n}</TooltipProvider>);

const data = { period: [{ role: "Driver", vacancies: 3, seekers: 2, names: ["driver"] }], open: [] };
const base = { data, zones: null, zoneTop: null, showZones: false, loading: false, error: false, retry: () => {}, periodLabel: "Last 15 days" };

describe("Top jobs district chips", () => {
  it("shows one chip per district, with the page's District filter marked", () => {
    const html = render(<TopJobsSection {...base} districts={{ options: [["all", "All UP"], ["Ghaziabad", "Ghaziabad"], ["Lucknow", "Lucknow"]], value: "Lucknow", onPick: () => {} }} />);
    expect(html).toContain('aria-label="District"');
    for (const d of ["All UP", "Ghaziabad", "Lucknow"]) expect(html).toContain(`>${d}</button>`);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Lucknow<\/button>/);
  });
  it("shows no district chips when there is no district choice", () => {
    expect(render(<TopJobsSection {...base} />)).not.toContain('aria-label="District"');
  });
});
