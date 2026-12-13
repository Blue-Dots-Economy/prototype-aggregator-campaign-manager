import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ read: vi.fn(), tabs: vi.fn() }));
vi.mock("./sheets.server", () => ({ readSheet: mocks.read, listSheetTabs: mocks.tabs }));
import { loadEcosystem } from "./ecosystem.server";

function sheetData(district: string) {
  return (sheetId: string, tab: string) => {
    if (tab === "OPEN_ROLES") return Promise.resolve({
      headers: ["id", "title", "location_district", "current_openings"],
      rows: [["job-1", "Role", district, "2"]], effectiveTab: tab, rowCount: 1,
    });
    if (tab === "job_application") return Promise.resolve({
      headers: ["id", "job_id", "user_district", "applied_at"],
      rows: [["app-1", "job-1", district, "2026-12-01"]], effectiveTab: tab, rowCount: 1,
    });
    return Promise.resolve({
      headers: ["id", "user_id", "location_district"],
      rows: [["profile-1", "user-1", district]], effectiveTab: tab, rowCount: 1,
    });
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tabs.mockImplementation(async () => ["OPEN_ROLES", "job_application", "seeker_profile"]);
});

describe("ecosystem district scoping", () => {
  it("returns zeros and an explicit flag instead of state-wide fallback rows", async () => {
    mocks.read.mockImplementation(sheetData("Other district"));
    const result = await loadEcosystem("UP", "Ghaziabad");
    expect(result).toMatchObject({
      jobs: [], districtUnmapped: true,
      applications: { total: 0, sample: [] },
      seekerCounts: { profiles: 0, accounts: 0, orgs: 0 },
    });
  });

  it("does not erase valid jobs when only applications are unmapped", async () => {
    mocks.read.mockImplementation((sheetId: string, tab: string) => {
      if (tab === "OPEN_ROLES") return Promise.resolve({ headers: ["id", "title", "location_district"], rows: [["job-1", "Role", "Ghaziabad"]], effectiveTab: tab, rowCount: 1 });
      if (tab === "job_application") return Promise.resolve({ headers: ["id", "job_id", "user_district"], rows: [["app-1", "job-2", "Other district"]], effectiveTab: tab, rowCount: 1 });
      return Promise.resolve({ headers: ["id", "user_id", "location_district"], rows: [["profile-1", "user-1", "Ghaziabad"]], effectiveTab: tab, rowCount: 1 });
    });
    const result = await loadEcosystem("UP", "Ghaziabad");
    expect(result.jobs).toHaveLength(1);
    expect(result.applications.total).toBe(0);
    expect(result.seekerCounts.profiles).toBe(1);
    expect(result.districtUnmapped).toBe(true);
  });

  it("keeps real district matches without flagging them", async () => {
    mocks.read.mockImplementation(sheetData("Ghaziabad"));
    const result = await loadEcosystem("UP", "Ghaziabad");
    expect(result.jobs).toHaveLength(1);
    expect(result.applications.total).toBe(1);
    expect(result.seekerCounts).toEqual({ profiles: 1, accounts: 1, orgs: 0 });
    expect(result.districtUnmapped).toBe(false);
  });
});
