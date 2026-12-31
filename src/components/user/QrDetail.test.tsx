// The QR dialog says the same thing as the page's table: same names, same base, same red rule.
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { TooltipProvider } from "@/components/ui/tooltip";
import { emptyArm } from "@/lib/district-extras.model";
import { QrNumbers } from "./QrDetail";
import { providerVals, seekerVals } from "./UnifiedBluedots";

const all = emptyArm();
Object.assign(all.seekers, { signedUp: 10, started: 9, live: 7, applied: 2, fields: { total: 8, location: 4, role: 3, education: 7, experience: 1, age: 8 } });
Object.assign(all.employers, { joined: 3, withLiveJob: 2 });
Object.assign(all.posts, { total: 9, periodLive: 5, periodOpenings: 40, periodLocated: 5, periodRole: 4, periodPositions: 3, periodPay: 2 });
const text = renderToString(<TooltipProvider><QrNumbers stats={{ all, last7: 1, last30: 2, first: null, last: null }} /></TooltipProvider>).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

describe("QR dialog", () => {
  it("shows every table number of the row under the same name with the same value", () => {
    const own = ["Not published", "With a live job", "Usable profile", "Jobs with minimum schema"]; // table only
    for (const v of [...providerVals(all, true), ...seekerVals(all, true)].filter(v => !own.includes(v.label))) {
      const at = text.split(`|${v.label} |`).slice(1).map(t => t.slice(0, 40));
      expect([v.label, at.length > 0]).toEqual([v.label, true]);
      expect([v.label, at.some(t => t.split("|").includes(v.pct ? `${v.n}%` : String(v.n)))]).toEqual([v.label, true]);
    }
  });
  it("explains field completion with its base and says so when nobody signed up", () => {
    expect(text).toContain("How many of the 8 live job seeker profiles have each detail filled in. % = filled in ÷ 8.");
    expect(renderToString(<QrNumbers />)).toContain("Nobody has signed up through this code yet.");
  });
});
