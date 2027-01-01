import { describe, expect, it } from "vitest";
import type { CampaignListItem } from "@/lib/snapshot.functions";
import type { LiveBatch } from "@/lib/raya-live.functions";
import {
  fmtDay,
  callsPerDay, campaignParam, countTabs, filterRows, findCampaign, formatSchedule, funnel, mergeCampaigns, type RequestRow,
} from "./pilot-campaigns";

const result = (campaignType: string, campaignDate: string, totalCalls = 100, answered = 40): CampaignListItem => ({
  campaignType, campaignDate, language: "hi", region: "GZB", totalCalls, answered, engaged: 10, highIntent: 5, converted: 2,
});
const request = (id: string, status: string, extra: Partial<RequestRow> = {}): RequestRow => ({
  id, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", program: "kkb", agent_name: "Seeker bot",
  batch_name: `Batch ${id}`, campaign_day: null, campaign_date: "2026-12-12", campaign_type: null, region: "GZB", language: "hi",
  city_campaign: null, channel: "outbound", cohort_intent: "High intent", contact_count: 500, schedule: null, concurrency: 5,
  max_retries: 2, retry_after_hrs: 4, requested_by: "a@b.org", status, batch_id: null, decline_reason: null, note: null, ...extra,
});
const batch = (batchId: string, status: string): LiveBatch => ({
  batchId, batchName: `Raya ${batchId}`, agentId: "a1", agentName: "Raya bot", status, concurrency: 5, maxRetries: 2, retryAfterHrs: 4,
  total: 300, dialed: 120, estimated: false, pickedUp: 50, pending: 180, inProgress: 2, completed: 50, unanswered: 60, failed: 10,
  schedule: null, createdAt: "2026-12-15T04:00:00Z", startedAt: "2026-12-15T05:00:00Z", raw: null,
});

describe("mergeCampaigns", () => {
  const rows = mergeCampaigns(
    [result("KKB_Hindi_Day24", "2026-12-10")],
    [
      request("p", "pending"),
      request("d", "declined", { decline_reason: "Too many" }),
      request("done", "approved", { campaign_type: "KKB_Hindi_Day24", campaign_date: "2026-12-10", batch_id: "b-done" }),
      request("run", "approved", { batch_id: "b-run" }),
      request("wait", "approved", { batch_id: "b-wait" }),
    ],
    [batch("b-run", "running"), batch("b-wait", "scheduled"), batch("b-done", "running"), batch("b-solo", "in_progress"), batch("b-old", "completed")],
  );
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));

  it("maps each source to one stage", () => {
    expect(byKey["q:p"].stage).toBe("planned");
    expect(byKey["q:d"].stage).toBe("declined");
    expect(byKey["q:run"].stage).toBe("running");
    expect(byKey["q:wait"].stage).toBe("scheduled");
    expect(byKey["b:b-solo"].stage).toBe("running");
    // Its rows have started to sync, but its batch is still calling.
    expect(byKey["r:KKB_Hindi_Day24|2026-12-10|GZB"].stage).toBe("running");
    expect(byKey["r:KKB_Hindi_Day24|2026-12-10|GZB"].live?.batchId).toBe("b-done");
  });

  it("folds an approved request into its finished result and never repeats a batch", () => {
    const done = byKey["r:KKB_Hindi_Day24|2026-12-10|GZB"];
    expect(done.request?.id).toBe("done");
    expect(done.contacts).toBe(500);
    expect(byKey["q:done"]).toBeUndefined();
    expect(byKey["b:b-done"]).toBeUndefined();
    expect(byKey["b:b-run"]).toBeUndefined();
    expect(byKey["b:b-old"]).toBeUndefined();
    expect(rows).toHaveLength(6);
  });

  it("treats a rejected request like a declined one", () => {
    const [row] = mergeCampaigns([], [request("x", "rejected")], []);
    expect(row.stage).toBe("declined");
  });

  it("counts tabs, with declined only under All", () => {
    expect(countTabs(rows)).toEqual({ planned: 1, scheduled: 1, running: 3, finished: 0, all: 6 });
  });

  it("filters by tab and searches name, agent and region", () => {
    expect(filterRows(rows, "running", "").map((r) => r.key).sort()).toEqual(["b:b-solo", "q:run", "r:KKB_Hindi_Day24|2026-12-10|GZB"]);
    expect(filterRows(rows, "all", "raya bot").map((r) => r.key).sort()).toEqual(["b:b-solo", "q:run", "q:wait", "r:KKB_Hindi_Day24|2026-12-10|GZB"]);
    expect(filterRows(rows, "all", "hindi").map((r) => r.key)).toEqual(["r:KKB_Hindi_Day24|2026-12-10|GZB"]);
    expect(filterRows(rows, "finished", "nothing")).toEqual([]);
  });

  it("sorts newest activity first", () => {
    expect(rows[0].key).toBe("q:run"); // live batch started 2026-12-15T05:00
  });

  it("finds a row from the link param and date", () => {
    expect(campaignParam(byKey["r:KKB_Hindi_Day24|2026-12-10|GZB"])).toBe("KKB_Hindi_Day24");
    expect(campaignParam(byKey["q:p"])).toBe("Batch p");
    expect(findCampaign(rows, "KKB_Hindi_Day24", "2026-12-10")?.key).toBe("r:KKB_Hindi_Day24|2026-12-10|GZB");
    expect(findCampaign(rows, "KKB_Hindi_Day24", "2030-01-01")?.key).toBe("r:KKB_Hindi_Day24|2026-12-10|GZB");
    expect(findCampaign(rows, "Nope")).toBeUndefined();
  });

  it("keeps two cities' runs of one campaign day apart and folds each request into its own city", () => {
    const ka = { ...result("KKB_Day24", "2026-12-10", 50, 20), region: "KA", language: "kn" };
    const two = mergeCampaigns(
      [result("KKB_Day24", "2026-12-10"), ka],
      [request("k", "approved", { campaign_type: "KKB_Day24", campaign_date: "2026-12-10", region: "KA" })],
      [],
    );
    const keyed = Object.fromEntries(two.map((r) => [r.key, r]));
    expect(two).toHaveLength(2);
    expect(keyed["r:KKB_Day24|2026-12-10|GZB"].calls).toBe(100);
    expect(keyed["r:KKB_Day24|2026-12-10|KA"].request?.id).toBe("k");
    expect(keyed["r:KKB_Day24|2026-12-10|GZB"].request).toBeNull();
    const param = campaignParam(keyed["r:KKB_Day24|2026-12-10|KA"]);
    expect(findCampaign(two, param, "2026-12-10", "KA")?.key).toBe("r:KKB_Day24|2026-12-10|KA");
    expect(findCampaign(two, param, "2026-12-10", "GZB")?.key).toBe("r:KKB_Day24|2026-12-10|GZB");
  });

  const day = { campaign_type: "KKB_Day24", campaign_date: "2026-12-10" };
  it("keeps the results reachable when a second request was approved for the same day", () => {
    const rows = mergeCampaigns([result("KKB_Day24", "2026-12-10")], [request("a", "approved", day), request("b", "approved", day)], []);
    expect(rows.map((r) => r.key)).toEqual(["r:KKB_Day24|2026-12-10|GZB"]);
    const live = mergeCampaigns([result("KKB_Day24", "2026-12-10")], [request("a", "approved", day), request("b", "approved", { ...day, batch_id: "x" })], [batch("x", "running")]);
    expect(live.map((r) => r.stage).sort()).toEqual(["finished", "running"]);
    expect(findCampaign(live, "KKB_Day24", "2026-12-10", "GZB")?.stage).toBe("finished");
  });
  it("opens the exact row a link names, and never another city's", () => {
    const rows = mergeCampaigns([], [request("old", "declined", day), request("new", "pending", { ...day, updated_at: "2026-12-05T00:00:00Z" })], []);
    expect(findCampaign(rows, "KKB_Day24", "2026-12-10", "GZB", "q:old")?.key).toBe("q:old");
    expect(findCampaign(rows, "KKB_Day24", "2026-12-10", "GZB", "q:gone")?.key).toBe("q:new");
    expect(findCampaign(rows, "KKB_Day24", "2026-12-10", "KA")).toBeUndefined();
  });
});

describe("funnel", () => {
  it("measures each step against the one before and names the biggest drop", () => {
    const f = funnel([{ label: "Called", value: 100 }, { label: "Answered", value: 40 }, { label: "Engaged", value: null }, { label: "Applied", value: 5 }]);
    expect(f.steps.map((s) => s.lost)).toEqual([null, 60, null, null]);
    expect(f.steps[1].lostShare).toBeCloseTo(0.6);
    expect(f.biggest?.label).toBe("Answered");
  });
  it("has no biggest drop when nothing is lost", () => {
    expect(funnel([{ label: "A", value: 0 }, { label: "B", value: 0 }]).biggest).toBeNull();
  });
});

describe("callsPerDay", () => {
  it("sums by date, splits unanswered and sorts", () => {
    expect(callsPerDay([
      { date: "2026-12-11", rows: 10, answered: 4 },
      { day: "2026-12-10", rows: 5, answered: 5 },
      { date: "2026-12-11", rows: 2, answered: 1 },
    ])).toEqual([
      { date: "2026-12-10", Answered: 5, Unanswered: 0 },
      { date: "2026-12-11", Answered: 5, Unanswered: 7 },
    ]);
  });
});

describe("formatSchedule", () => {
  it("formats days and window, and a dash when missing", () => {
    expect(formatSchedule({ days: [1, 3], start_time: "10:00", end_time: "18:00", timezone: "Asia/Kolkata" })).toBe("Mon, Wed · 10:00–18:00 Asia/Kolkata");
    expect(formatSchedule(null)).toBe("—");
  });
});

describe("fmtDay", () => {
  it("shows a UTC timestamp as its IST day", () => {
    // 2026-12-09 20:00 UTC is 2026-12-10 01:30 IST.
    expect(fmtDay("2026-12-09T20:00:00Z")).toBe("Dec 10, 2026");
    expect(fmtDay("2026-12-09")).toBe("Dec 9, 2026");
  });
});
