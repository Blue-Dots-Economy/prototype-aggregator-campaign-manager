import { describe, expect, it } from "vitest";
import { chipSources, sourceState } from "./sync-freshness";

const now = Date.parse("2026-12-15T12:00:00+05:30");

describe("sourceState", () => {
  it("is empty when the source holds no rows", () => {
    expect(sourceState({ at: "2026-12-15T06:00:00Z", rows: 0, latestDay: null }, now)).toEqual({ tone: "empty", gap: "No rows stored" });
  });
  it("is never when there is no sync time", () => {
    expect(sourceState({ at: null, rows: null, latestDay: null }, now).tone).toBe("never");
  });
  it("flags a newest data day older than 7 days, even after a fresh sync", () => {
    expect(sourceState({ at: "2026-12-15T05:00:00Z", rows: 900, latestDay: "2026-08-21" }, now))
      .toEqual({ tone: "stale", gap: "Newest data is from 21 Aug 2026 (116 days old)" });
  });
  it("flags a sync older than 24 hours", () => {
    expect(sourceState({ at: "2026-12-13T06:00:00Z", rows: 900, latestDay: "2026-12-12" }, now))
      .toEqual({ tone: "stale", gap: "Last synced 2 days ago" });
  });
  it("is ok when recent", () => {
    expect(sourceState({ at: "2026-12-15T05:00:00Z", rows: 900, latestDay: "2026-12-12" }, now)).toEqual({ tone: "ok", gap: null });
  });
  it("trusts a live source", () => {
    expect(sourceState({ at: null, rows: null, latestDay: null, live: true }, now)).toEqual({ tone: "live", gap: null });
    expect(sourceState({ at: null, rows: 5, latestDay: "2026-08-21", live: true }, now).tone).toBe("stale");
  });
});

describe("chipSources", () => {
  it("maps stored sources to the freshness chip shape and skips live ones", () => {
    const sources = [
      { key: "raya", label: "Raya calls", at: null, rows: 0, latestDay: null },
      { key: "kkb", label: "KKB sheet", at: "2026-12-15T05:00:00Z", rows: 9, latestDay: null },
      { key: "eco", label: "Ecosystem", at: null, rows: null, latestDay: null, live: true },
    ];
    expect(chipSources(sources)).toEqual([{ label: "Raya calls", at: null }, { label: "KKB sheet", at: "2026-12-15T05:00:00Z" }]);
    expect(chipSources(sources, ["kkb"])).toEqual([{ label: "KKB sheet", at: "2026-12-15T05:00:00Z" }]);
  });
});
