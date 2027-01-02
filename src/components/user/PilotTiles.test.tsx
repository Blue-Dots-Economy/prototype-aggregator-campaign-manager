import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { TooltipProvider } from "@/components/ui/tooltip";
import { emptyArm } from "@/lib/district-extras.model";
import { PilotTiles } from "./PilotTiles";

const arm = (k: number) => {
  const a = emptyArm();
  Object.assign(a.seekers, { signedUp: 1240 * k, live: 860 * k, usable: 430 * k, applied: 77 * k });
  Object.assign(a.employers, { joined: 312 * k, withLiveJob: 200 * k });
  Object.assign(a.posts, { periodLive: 95 * k, periodOpenings: 3410 * k, openings: 9000 * k });
  a.open.livePeople = 5000 * k;
  return a;
};
const render = (props: Parameters<typeof PilotTiles>[0]) => renderToString(<TooltipProvider><PilotTiles {...props} /></TooltipProvider>);

describe("PilotTiles", () => {
  it("same numbers as Headline, no red without a fall", () => {
    const html = render({ total: arm(1), prev: arm(1), days: 15, failed: false, onOpen: () => {} });
    for (const n of ["1,240", "860", "312", "3,410", "77", "430", "95", "112", "810", "5,000", "9,000"]) expect(html).toContain(n);
    for (const t of ["Job seekers joined", "Joined and live now", "MSMEs joined", "Vacancies"]) expect(html).toContain(t);
    expect(html).not.toContain("text-red-600");
  });
  it("falling delta is red", () => {
    const html = render({ total: arm(1), prev: arm(2), days: 15, failed: false });
    expect(html).toContain("fewer than the 15 days before");
    expect(html).toContain("text-red-600");
  });
});
