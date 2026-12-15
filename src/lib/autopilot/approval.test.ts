import { describe, expect, it } from "vitest";
import {
  allocateListLines, approvable, approvalConfirmation, approvalTiming,
  buildIsStale, confirmationError, contactExclusion, cutForTime, scheduledCityRefusal, startRefusal,
} from "./approval";

const built = {
  status: "draft", day: "2026-12-18",
  builtAt: "2026-12-18T10:00:00.000Z", completedAt: "2026-12-18T10:00:01.000Z",
};
const beforeDeadline = new Date("2026-12-18T13:00:00+05:30");

describe("Autopilot approval gate", () => {
  it("refuses Hubli preview and approval with the owner-decision message", () => {
    expect(scheduledCityRefusal("hubli")).toBe("Hubli-Dharwad campaigns are not scheduled from this dashboard.");
    expect(scheduledCityRefusal("gzb")).toBeNull();
  });

  it("allows only a finished draft before 20:00 IST", () => {
    expect(approvable(built, beforeDeadline)).toEqual({ ok: true });
    expect(approvable({ ...built, completedAt: null }, beforeDeadline)).toEqual({
      ok: false, message: "This plan has not finished building.",
    });
  });

  it("returns clear state and deadline messages", () => {
    expect(approvable({ ...built, status: "approved" }, beforeDeadline)).toEqual({
      ok: false, message: "This plan is already approved.",
    });
    expect(approvable({ ...built, status: "rejected" }, beforeDeadline)).toEqual({
      ok: false, message: "This plan has been rejected.",
    });
    expect(approvable(built, new Date("2026-12-18T20:00:00+05:30"))).toEqual({
      ok: false, message: "The 20:00 IST approval deadline for this plan has passed.",
    });
  });
});

describe("typed confirmation and stale review", () => {
  it("builds the exact Ghaziabad confirmation", () => {
    const expected = "Ghaziabad 18 Dec";
    expect(approvalConfirmation("gzb", "2026-12-18")).toBe(expected);
    expect(confirmationError(expected, `  ${expected}  `)).toBeNull();
    expect(confirmationError(expected, `${expected}!`)).toBe(`Type "${expected}" to approve.`);
  });

  it("detects a rebuilt plan by its exact build timestamp", () => {
    expect(buildIsStale(built.builtAt, built.builtAt)).toBe(false);
    expect(buildIsStale(built.builtAt, "2026-12-18T11:00:00.000Z")).toBe(true);
    expect(buildIsStale(built.builtAt, null)).toBe(true);
  });
});

describe("contact re-check", () => {
  const eligible = {
    key: "9876543210", duplicate: false, day: "2026-12-18",
    status: { status: "new", nextDue: null, lastDay: null },
    calledToday: false, activeCampaign: false, doNotCall: false,
  };

  it("keeps a currently callable new contact", () => {
    expect(contactExclusion(eligible)).toBeNull();
  });

  it.each([
    [{ ...eligible, key: null }, "invalid"],
    [{ ...eligible, duplicate: true }, "duplicate"],
    [{ ...eligible, doNotCall: true }, "do_not_call"],
    [{ ...eligible, status: { ...eligible.status, status: "retired" } }, "not_callable"],
    [{ ...eligible, status: { ...eligible.status, status: "callback", nextDue: "2026-12-19" } }, "callback_not_due"],
    [{ ...eligible, status: { ...eligible.status, lastDay: "2026-12-18" } }, "called_today"],
    [{ ...eligible, calledToday: true }, "called_today"],
    [{ ...eligible, activeCampaign: true }, "active_campaign"],
  ])("removes the matching unsafe contact", (input, expected) => {
    expect(contactExclusion(input)).toBe(expected);
  });

  it("allows a callback whose due day has arrived", () => {
    expect(contactExclusion({ ...eligible, status: { ...eligible.status, status: "callback", nextDue: "2026-12-18" } })).toBeNull();
  });
});

describe("approval timing and late cut", () => {
  it("schedules at 17:00 before the two-minute start boundary", () => {
    const timing = approvalTiming("2026-12-18", new Date("2026-12-18T16:57:59+05:30"));
    expect(timing).toMatchObject({ startNow: false, startTime: "17:00", endTime: "21:00", share: 1, weekday: 5 });
  });

  it("starts at once within two minutes of 17:00 and clamps the remaining-time share", () => {
    expect(approvalTiming("2026-12-18", new Date("2026-12-18T16:58:00+05:30"))).toMatchObject({ startNow: true, startTime: "16:58", share: 1 });
    expect(approvalTiming("2026-12-18", new Date("2026-12-18T17:00:00+05:30"))).toMatchObject({ startNow: true, startTime: "17:00", share: 1 });
    expect(approvalTiming("2026-12-18", new Date("2026-12-18T18:00:00+05:30")).share).toBe(0.75);
    expect(approvalTiming("2026-12-18", new Date("2026-12-18T20:00:00+05:30")).share).toBe(0.25);
    expect(approvalTiming("2026-12-18", new Date("2026-12-18T21:01:00+05:30")).share).toBe(0);
    expect(approvalTiming("2026-12-18", new Date("2026-12-18T16:00:00+05:30")).share).toBe(1);
  });

  it("keeps only the build-order prefix and reports the cut", () => {
    expect(cutForTime(["first", "second", "third", "fourth"], 0.75)).toEqual({ kept: ["first", "second", "third"], trimmed: 1 });
    expect(cutForTime(["first"], 0.25)).toEqual({ kept: [], trimmed: 1 });
  });
});

describe("line allocation", () => {
  it("lowers a list to the free lines and carries the remainder forward", () => {
    expect(allocateListLines(8, 5)).toEqual({ lines: 5, remaining: 0 });
    expect(allocateListLines(3, 5)).toEqual({ lines: 3, remaining: 2 });
  });

  it("allocates no line when capacity is exhausted", () => {
    expect(allocateListLines(4, 0)).toEqual({ lines: 0, remaining: 0 });
  });
});

describe("Raya start result", () => {
  it("counts a created batch as failed when Raya refuses to start it", () => {
    expect(startRefusal({ status: "error", message: "Start refused" })).toBe("Start refused");
    expect(startRefusal({ success: false })).toBe("Raya refused to start the batch.");
  });

  it("accepts started and scheduled responses", () => {
    expect(startRefusal({ status: "started" })).toBeNull();
    expect(startRefusal({ batch: { status: "scheduled" } })).toBeNull();
  });
});
