import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pilot: vi.fn(), sbFor: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({
  handler: (fn: () => unknown) => fn,
}) }));
vi.mock("../write-auth.server", () => ({ requirePilot: mocks.pilot }));
vi.mock("../db.server", () => ({ sbFor: mocks.sbFor, sbForRead: mocks.sbFor }));

import { fetchSyncSources } from "./sync-sources.functions";

describe("fetchSyncSources", () => {
  it("refuses any login other than the pilot before reading a source", async () => {
    mocks.pilot.mockRejectedValue(new Error("Unauthorized"));
    await expect((fetchSyncSources as unknown as () => Promise<unknown>)()).rejects.toThrow("Unauthorized");
    expect(mocks.sbFor).not.toHaveBeenCalled();
  });
});
