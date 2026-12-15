import { describe, expect, it } from "vitest";
import { agoText, istClock } from "./live-jobs.format";
import { istMidnight } from "./ecosystem.bluedot.server";

describe("live jobs helpers", () => {
  const now = Date.parse("2026-12-14T10:00:00Z");
  it("formats ago text", () => {
    expect(agoText(null, now)).toBe("No postings yet");
    expect(agoText("2026-12-14T09:55:00Z", now)).toBe("Last posted 5 min ago");
    expect(agoText("2026-12-14T07:00:00Z", now)).toBe("Last posted 3 h ago");
  });
  it("IST midnight rolls over at 18:30 UTC", () => {
    expect(istMidnight(Date.parse("2026-12-14T18:29:00Z"))).toBe("2026-12-14T00:00:00+05:30");
    expect(istMidnight(Date.parse("2026-12-14T18:31:00Z"))).toBe("2026-12-15T00:00:00+05:30");
  });
  it("IST clock", () => expect(istClock("2026-12-14T10:00:00Z")).toBe("15:30:00"));
});
