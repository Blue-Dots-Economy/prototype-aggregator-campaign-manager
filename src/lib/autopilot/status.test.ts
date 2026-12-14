import { describe, expect, it } from "vitest";
import { addDays, phoneKey, statusOf, type AutopilotHistoryCall } from "./status";

function call(day: string, connected = false, dropReason: string | null = null, extra: Partial<AutopilotHistoryCall> = {}): AutopilotHistoryCall {
  return { day, connected, dropReason, program: "kkb", direction: "outbound", isTest: false, ...extra };
}

describe("Autopilot contact status first-match rules", () => {
  it("treats never-called people as New", () => expect(statusOf([], "2026-12-14")).toMatchObject({ status: "new", evenings: 0 }));
  it("puts DNC first even with other history", () => expect(statusOf([call("2026-12-13", true, "Wrong number")], "2026-12-14", true).status).toBe("do_not_call"));
  it("retires any Wrong number", () => expect(statusOf([call("2025-01-01", true, "Wrong number")], "2026-12-14").status).toBe("retired"));
  it("retires five distinct evenings with no answer, not five attempts", () => {
    const history = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"].flatMap((day) => [call(day), call(day)]);
    const result = statusOf(history, "2026-12-14");
    expect(result).toMatchObject({ status: "retired", evenings: 5, answeredEvenings: 0 });
  });
  it("does not retire five attempts on one evening", () => {
    const result = statusOf(Array.from({ length: 5 }, () => call("2026-12-01")), "2026-12-02");
    expect(result.status).not.toBe("retired");
    expect(result.evenings).toBe(1);
  });
  it("rests Said not looking and Already employed for 90 days", () => {
    for (const reason of ["Said not looking", "Already employed"]) {
      expect(statusOf([call("2026-12-01", true, reason)], "2026-12-14").status).toBe("not_interested");
    }
  });
  it("makes not-interested people Due on day 90", () => {
    const last = "2026-12-01";
    expect(statusOf([call(last, true, "Said not looking")], addDays(last, 89)).status).toBe("not_interested");
    expect(statusOf([call(last, true, "Said not looking")], addDays(last, 90)).status).toBe("due");
  });
  it("uses callback_at and its IST calendar day", () => {
    const result = statusOf([call("2026-12-14", true, null, { callbackAt: "2026-12-15T10:00:00+05:30" })], "2026-12-14");
    expect(result).toMatchObject({ status: "callback", nextDue: "2026-12-15" });
  });
  it("schedules Asked to call later for the next day, including after 21:00", () => {
    expect(statusOf([call("2026-12-14", true, "Asked to call later")], "2026-12-14T20:30:00+05:30").nextDue).toBe("2026-12-15");
    expect(statusOf([call("2026-12-14", true, "Asked to call later")], "2026-12-14T21:30:00+05:30").nextDue).toBe("2026-12-15");
  });
  it("rests on the third consecutive unanswered evening", () => {
    const history = [call("2026-12-01"), call("2026-12-02"), call("2026-12-03")];
    const result = statusOf(history, "2026-12-04");
    expect(result).toMatchObject({ status: "resting", reason: "Hard to reach: resting for 60 days", nextDue: addDays("2026-12-03", 60) });
  });
  it("distinguishes hard-rest day 59 from day 60", () => {
    const history = [call("2026-12-01"), call("2026-12-02"), call("2026-12-03")];
    expect(statusOf(history, addDays("2026-12-03", 59)).status).toBe("resting");
    expect(statusOf(history, addDays("2026-12-03", 60)).status).toBe("due");
  });
  it("retires someone still unanswered on the final try", () => {
    const history = [call("2026-12-01"), call("2026-12-02"), call("2026-12-03"), call(addDays("2026-12-03", 60))];
    expect(statusOf(history, addDays("2026-12-03", 61))).toMatchObject({ status: "retired", reason: "Still unanswered after the final try" });
  });
  it("tries again only on the first unanswered evening yesterday", () => {
    expect(statusOf([call("2026-12-13")], "2026-12-14").status).toBe("try_again");
    expect(statusOf([call("2026-12-12"), call("2026-12-13")], "2026-12-14").status).not.toBe("try_again");
  });
  it("distinguishes rest day 14 from day 15", () => {
    expect(statusOf([call("2026-11-30")], "2026-12-14").status).toBe("resting");
    expect(statusOf([call("2026-11-30")], "2026-12-15").status).toBe("due");
  });
  it("uses the seven-day employer rest boundary", () => {
    const history = [call("2026-12-08", false, null, { program: "dkb" })];
    expect(statusOf(history, "2026-12-14").status).toBe("resting");
    expect(statusOf(history, "2026-12-15").status).toBe("due");
  });
  it("ignores inbound and test calls", () => {
    expect(statusOf([call("2026-12-13", false, null, { direction: "inbound" }), call("2026-12-13", false, null, { isTest: true })], "2026-12-14").status).toBe("new");
  });
});

describe("Autopilot phone keys", () => {
  for (const [input, expected] of [["+91 98765-43210", "9876543210"], ["09876543210", "9876543210"], ["9876543210", "9876543210"], ["1234567890", null], ["123", null]] as const) {
    it(`${String(input)} -> ${String(expected)}`, () => expect(phoneKey(input)).toBe(expected));
  }
});
