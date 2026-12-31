import { describe, expect, it, vi } from "vitest";
import { CATCH_LABEL, jobArea, isDay, fmtNum, fmtWindow, periodWindow, placeFromPoint, placeFromText, previousWindow, roleGroup, sortRows, splitOpenings, splitRoles, visibleTo, NEARBY, OTHER, UNKNOWN, type PeriodKey } from "./district-dashboard.model";

describe("places", () => {
  it("puts points in the nearest district and zone", () => {
    expect(placeFromPoint(28.751, 77.29, false)).toEqual({ original: "Ghaziabad", district: "Ghaziabad", zone: "Loni & Tronica City" });
    expect(placeFromPoint(28.63, 77.21, false)).toMatchObject({ original: "Delhi", district: OTHER, zone: null });
    expect(placeFromPoint(28.73, 77.78, false)).toEqual({ original: "Hapur", district: "Ghaziabad", zone: NEARBY });
    expect(placeFromPoint(26.85, 80.94, false)?.district).toBe("Lucknow");
    expect(placeFromPoint(19.07, 72.87, false)).toMatchObject({ district: OTHER, original: OTHER });
  });
  it("treats default and missing points as no location", () => {
    expect(placeFromPoint(28.67, 77.44, true)).toBeNull();
    expect(placeFromPoint(null, null, false)).toBeNull();
    expect(placeFromPoint(0, 0, false)).toBeNull();
  });
  it("reads QR district text, Hindi included", () => {
    expect(placeFromText("गाजियाबाद")?.district).toBe("Ghaziabad");
    expect(placeFromText("Greater Noida")?.district).toBe("Gautam Buddh Nagar");
    expect(placeFromText("Pune")?.district).toBe(OTHER);
    expect(placeFromText("")).toBeNull();
  });
  it("scopes logins", () => {
    const gzb = placeFromPoint(28.67, 77.44, false)!, lko = placeFromPoint(26.85, 80.95, false)!, none = { original: UNKNOWN, district: UNKNOWN, zone: null };
    expect(visibleTo("hhh", gzb, "web")).toBe(true);
    expect(visibleTo("hhh", lko, "web")).toBe(false);
    expect(visibleTo("samadhan", gzb, "web")).toBe(false);
    expect(visibleTo("samadhan", lko, "web")).toBe(true);
    expect(visibleTo("samadhan", none, "voice")).toBe(true);
    expect(visibleTo("samadhan", none, "web")).toBe(false);
  });
});

describe("periods", () => {
  const now = Date.parse("2026-12-20T12:30:00+05:30"); // a Sunday
  const w = (k: PeriodKey, c?: { from?: string; to?: string }) => periodWindow(k, now, c);
  it("builds IST windows, weeks from Monday", () => {
    expect(w("today")).toEqual({ from: "2026-12-20", to: "2026-12-20" });
    expect(w("last7")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(w("this_week")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(w("this_month")).toEqual({ from: "2026-12-01", to: "2026-12-20" });
    expect(w("last_month")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(w("all")).toBeNull();
    expect(w("custom", { from: "2026-12-10", to: "2026-12-01" })).toEqual({ from: "2026-12-01", to: "2026-12-10" });
  });
  it("accepts real calendar days only", () => {
    expect(isDay("2026-12-20")).toBe(true);
    for (const v of ["2026-13-01", "2026-02-30", "2026-1-01", 20261220, undefined]) expect(isDay(v)).toBe(false);
    expect(w("custom", { from: "2026-13-01", to: "2026-13-02" })).toBeNull();
  });
  it("compares with the same number of days before, never before the first data day", () => {
    expect(previousWindow(w("last7"), "2026-01-01")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(previousWindow(w("last7"), "2026-12-10")).toBeNull();
    expect(previousWindow(null, "2026-01-01")).toBeNull();
  });
  it("formats dates and numbers the house way", () => {
    expect(fmtWindow(w("last7"))).toBe("14 Dec to 20 Dec 2026");
    expect(fmtNum(123456)).toBe("1,23,456");
  });
});

describe("rows and roles", () => {
  it("sorts A to Z with catch-all rows last in the fixed order", () => {
    const rows = sortRows(["Location not known", "zeta", CATCH_LABEL.bulk, "Alpha", OTHER, CATCH_LABEL.web].map(label => ({ label })));
    expect(rows.map(r => r.label)).toEqual(["Alpha", "zeta", CATCH_LABEL.web, CATCH_LABEL.bulk, OTHER, "Location not known"]);
  });
  it("merges role names and splits openings", () => {
    expect(roleGroup("Tally operator")).toBe("Accounts");
    expect(roleGroup("Sewing machine operator")).toBe("Tailor");
    expect(roleGroup("Packing helper")).toBe("Packer");
    expect(roleGroup("any")).toBeNull();
    expect(roleGroup("Florist")).toBe("Florist");
    expect(splitRoles("Packer / Helper & Driver, cook and cleaner")).toEqual(["Packer", "Helper", "Driver", "cook", "cleaner"]);
    expect(splitRoles("N/A")).toEqual([]);
    expect(roleGroup("Steward")).not.toBe("Healthcare");
    expect(roleGroup("Ward boy")).toBe("Healthcare");
    expect(splitOpenings(10, 3)).toEqual([4, 3, 3]);
  });
});

describe("jobArea", () => {
  it("places a job by its own point, folding neighbours in like Parth's page", () => {
    expect(jobArea({ lat: 26.45, lng: 80.33, is_default_geo: false })).toBe("Kanpur");
    expect(jobArea({ lat: 26.55, lng: 80.49, is_default_geo: false })).toBe("Kanpur"); // Unnao
    expect(jobArea({ lat: 28.57, lng: 77.32, is_default_geo: false })).toBe("Noida");
    expect(jobArea({ lat: 28.4, lng: 77.85, is_default_geo: false })).toBe("Noida"); // Bulandshahr
    expect(jobArea({ lat: 28.63, lng: 77.22, is_default_geo: false })).toBe("other"); // Delhi
    expect(jobArea({ lat: 26.85, lng: 80.95, is_default_geo: true })).toBe("unknown");
    expect(jobArea({ lat: null, lng: null, is_default_geo: false })).toBe("unknown");
  });
});
