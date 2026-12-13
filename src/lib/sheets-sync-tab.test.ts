import { describe, expect, it } from "vitest";
import { assertConfiguredSyncTab } from "./sheets.server";

describe("sheet sync tab protection", () => {
  it("rejects a fallback tab when the configured tab was renamed", () => {
    expect(() => assertConfiguredSyncTab("Configured", "First tab")).toThrow("sync skipped to protect existing rows");
  });

  it("allows the configured tab and first-tab fallback for an empty configuration", () => {
    expect(() => assertConfiguredSyncTab("Configured", "Configured")).not.toThrow();
    expect(() => assertConfiguredSyncTab("", "First tab")).not.toThrow();
    expect(() => assertConfiguredSyncTab(null, "First tab")).not.toThrow();
  });
});
