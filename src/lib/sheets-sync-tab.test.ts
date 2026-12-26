import { describe, expect, it } from "vitest";
import { assertConfiguredSyncTab, isRangeParseError, valuesUrl } from "./sheets.server";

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

describe("sheet range errors", () => {
  it("treats a page past the grid as end of data, not a bad tab", () => {
    expect(isRangeParseError('{"error":{"code":400,"message":"Range (\'Calls\'!A2001:Z4000) exceeds grid limits. Max rows: 2000","status":"INVALID_ARGUMENT"}}')).toBe(false);
    expect(isRangeParseError("Unable to parse range: 'Missing'!A1:ZZ1")).toBe(true);
  });
});

describe("sheet values URL", () => {
  it("encodes the range so # ? / in a tab name stay in the path", () => {
    const url = new URL(valuesUrl("sid", "'Day 1 #2/KKB?'!A1:ZZ1") + "?valueRenderOption=FORMATTED_VALUE");
    expect(url.hash).toBe("");
    expect(url.search).toBe("?valueRenderOption=FORMATTED_VALUE");
    expect(decodeURIComponent(url.pathname.split("/values/")[1])).toBe("'Day 1 #2/KKB?'!A1:ZZ1");
  });
});
