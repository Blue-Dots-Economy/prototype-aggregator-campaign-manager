import { describe, expect, it, vi } from "vitest";
import { CATCH_LABEL, isDay, fmtNum, fmtWindow, periodWindow, placeFromPoint, placeFromText, previousWindow, roleGroup, sortRows, splitOpenings, splitRoles, visibleTo, NEARBY, OTHER, UNKNOWN, type PeriodKey } from "./district-dashboard.model";
import { buildModel, fieldShares, itemsFor, keyOf, rowsFor, tableCells, topRoles, total, underPath } from "./district-dashboard.view";
import type { DistrictPayload } from "./district-dashboard.server";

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
    expect(splitOpenings(10, 3)).toEqual([4, 3, 3]);
  });
});

const payload = (): DistrictPayload => ({
  login: "ekstep", districts: ["Ghaziabad", "Lucknow", OTHER, UNKNOWN], dataTill: "2026-12-20T06:00:00Z", firstDay: "2026-11-01", warnings: [],
  places: [{ original: "Ghaziabad", district: "Ghaziabad", zone: "Modinagar" }, { original: "Lucknow", district: "Lucknow", zone: null }, { original: UNKNOWN, district: UNKNOWN, zone: null }],
  units: [
    { key: "agg:A", label: "Agg A", level: "agg", parent: -1 }, { key: "coord:c1", label: "Coxxx", level: "coord", parent: 0 }, { key: "qr:q1", label: "Fair", level: "qr", parent: 1, url: "https://x.example/q1" },
    { key: "qr:q2", label: "Silent QR", level: "qr", parent: 1 },
    { key: "agg:x:voice", label: CATCH_LABEL.voice, level: "agg", parent: -1 }, { key: "coord:x:voice", label: CATCH_LABEL.voice, level: "coord", parent: 4 }, { key: "qr:x:voice", label: CATCH_LABEL.voice, level: "qr", parent: 5 },
  ],
  roles: ["Tally operator, Packer", "Packing helper"],
  seekers: [["2026-12-15", 0, 0, 1, 2, 0, "2026-12-15", "aaaa1111"], ["2026-12-16", 1, 4, 5, 6, 1, null, "bbbb2222"], ["2026-11-02", 2, 4, 5, 6, 1, null, "cccc3333"]],
  profiles: [[0, "2026-12-15", 1, 15, 1], [1, "2026-12-16", 1, 2, 1], [2, "2026-11-02", 0, 0, -1]],
  providers: [["2026-12-14", 0, 0, 1, 2, 0, null, "m1"], ["2026-12-18", 1, 4, 5, 6, 1, "2026-12-18", "m2"]],
  posts: [[0, "2026-12-15", 0, 5, 0, 0, 0, "p0", 0, 1, 2], [1, "2026-12-18", 1, 7, 7, 0, 1, "p1", 4, 5, 6], [1, "2026-11-05", 1, 3, 15, 1, 1, "p2", 4, 5, 6]],
});

describe("dashboard view", () => {
  const m = buildModel(payload());
  const last7 = { from: "2026-12-14", to: "2026-12-20" };
  const all = () => true;
  it("rows add up to the total at every level and period", () => {
    for (const w of [last7, null, { from: "2026-12-20", to: "2026-12-20" }]) for (const tab of ["jobs", "seekers"] as const) for (const level of ["district", "agg", "coord", "qr"] as const) {
      const metric = tab === "jobs" ? "vacancies" : "profiles";
      const rows = rowsFor(m, tab, [], level);
      const sum = rows.reduce((s, r) => s + total(itemsFor(m, tab, metric, w, x => keyOf(m, x, level) === r.key)), 0);
      expect(sum).toBe(total(itemsFor(m, tab, metric, w, all)));
    }
  });
  it("keeps the same rows in every period and shows silent QR codes", () => {
    const qrRows = rowsFor(m, "seekers", [{ level: "agg", key: "agg:A" }, { level: "coord", key: "coord:c1" }], "qr").map(r => r.label);
    expect(qrRows).toEqual(["Fair", "Silent QR"]);
    expect(rowsFor(m, "jobs", [], "district").map(r => r.label)).toEqual(["Ghaziabad", "Lucknow", OTHER, UNKNOWN]);
  });
  it("counts live posts only and call lists against the period end", () => {
    expect(total(itemsFor(m, "jobs", "vacancies", last7, all))).toBe(7);
    expect(total(itemsFor(m, "jobs", "vacancies", null, all))).toBe(10);
    expect(itemsFor(m, "jobs", "callM", last7, all).map(x => (x.item as { id: string }).id)).toEqual(["m1"]);
    expect(itemsFor(m, "seekers", "callS", last7, all)).toHaveLength(1);
    expect(itemsFor(m, "seekers", "usable", last7, all)).toHaveLength(1);
  });
  it("All time call lists hold those with nothing open now", () => {
    expect(itemsFor(m, "jobs", "callM", null, all).map(x => (x.item as { id: string }).id)).toEqual(["m1"]);
    expect(itemsFor(m, "seekers", "callS", null, all)).toHaveLength(2);
  });
  it("one-pass table cells match the per-row numbers", () => {
    for (const tab of ["jobs", "seekers"] as const) for (const w of [last7, null]) {
      const cells = tableCells(m, tab, w, all, "agg");
      for (const r of rowsFor(m, tab, [], "agg")) {
        const k = (x: Parameters<typeof keyOf>[1]) => keyOf(m, x, "agg") === r.key;
        expect(cells.byKey.get(r.key)?.v ?? 0).toBe(total(itemsFor(m, tab, tab === "jobs" ? "vacancies" : "profiles", w, k)));
        expect(cells.byKey.get(r.key)?.have ?? [0, 0, 0, 0]).toEqual(fieldShares(m, tab, w, k).have);
      }
    }
  });
  it("% columns count live records only on both sides", () => {
    expect(fieldShares(m, "jobs", last7, all)).toEqual({ of: 1, have: [1, 1, 1, 0] });
    expect(fieldShares(m, "seekers", last7, underPath(m, [{ level: "district", key: "Ghaziabad" }]))).toEqual({ of: 1, have: [1, 1, 1, 1] });
  });
  it("ranks roles with openings split across merged names", () => {
    const { need, want } = topRoles(m, "live", all);
    expect(need.map(l => [l.group, l.value])).toEqual([["Packer", 6], ["Accounts", 4]]);
    expect(want.map(l => [l.group, l.value])).toEqual([["Packer", 2]]);
  });
});

const auth = vi.hoisted(() => ({ read: vi.fn(), role: { value: "jfc" as string }, load: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ handler: (fn: unknown) => fn }) }));
vi.mock("./write-auth.server", () => ({ requireSessionRead: auth.read }));
vi.mock("./db.server", () => ({ sbForAuth: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: auth.role.value, active: true }, error: null }) }) }) }) }) }));
vi.mock("./district-dashboard.server", () => ({ loadDistrictDashboard: auth.load }));
describe("fetchDistrictDashboard access", () => {
  it("refuses other roles before any data read", async () => {
    const { fetchDistrictDashboard } = await import("./district-dashboard.functions");
    auth.read.mockResolvedValue("x@example.org");
    for (const role of ["jfc", "user", "coordinator", "owner", "voicera", "ecosystem"]) {
      auth.role.value = role;
      await expect((fetchDistrictDashboard as unknown as () => Promise<unknown>)()).rejects.toThrow("Unauthorized");
    }
    expect(auth.load).not.toHaveBeenCalled();
    auth.role.value = "samadhan"; auth.load.mockResolvedValue({ ok: 1 });
    await (fetchDistrictDashboard as unknown as () => Promise<unknown>)();
    expect(auth.load).toHaveBeenCalledWith("samadhan");
  });
  it("needs a signed session", async () => {
    const { fetchDistrictDashboard } = await import("./district-dashboard.functions");
    auth.read.mockRejectedValue(new Error("Please sign in again"));
    await expect((fetchDistrictDashboard as unknown as () => Promise<unknown>)()).rejects.toThrow("sign in");
  });
});
