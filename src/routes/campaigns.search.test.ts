// The pilot period bar offers Last 30 days on Campaigns, so the URL must keep it.
import { describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", async (orig) => ({ ...(await orig<object>()), createFileRoute: () => (opts: object) => ({ options: opts }) }));
import { Route } from "./campaigns";

const validate = (Route as unknown as { options: { validateSearch: (s: Record<string, unknown>) => { period?: string } } }).options.validateSearch;

describe("campaigns search", () => {
  it("keeps every period the period bar offers", () => {
    for (const p of ["today", "yesterday", "this_week", "last_week", "last_30_days", "this_month", "last_month"]) expect(validate({ period: p }).period).toBe(p);
  });
  it("drops unknown periods", () => {
    expect(validate({ period: "custom" }).period).toBeUndefined();
  });
});
