import { describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ count: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ handler: (fn: unknown) => fn }) }));
vi.mock("./ecosystem.bluedot.server", () => ({ countLiveJobs: m.count }));
import { getLiveJobCounts } from "./live-jobs.functions";
describe("live job cache", () => {
  it("shares completed values, never a promise from another request", async () => {
    let finish: ((value: unknown[]) => void) | undefined;
    m.count.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce([{ state: "UP", total: 2, open: 2, today: 0, lastPostedAt: null }]);
    const first = getLiveJobCounts();
    await vi.waitFor(() => expect(m.count).toHaveBeenCalledTimes(1));
    await expect(getLiveJobCounts()).resolves.toMatchObject({ ok: true, states: [{ total: 2 }] });
    expect(m.count).toHaveBeenCalledTimes(2);
    finish?.([{ state: "UP", total: 1, open: 1, today: 0, lastPostedAt: null }]);
    await first;
    await expect(getLiveJobCounts()).resolves.toMatchObject({ ok: true, states: [{ total: 1 }] });
    expect(m.count).toHaveBeenCalledTimes(2);
  });
});
