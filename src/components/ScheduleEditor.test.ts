import { describe, expect, it } from "vitest";
import { firstCallDate, makeDefaultSchedule, movePassedStart, scheduleStartPassed } from "./ScheduleEditor";

// 2026-12-15 is a Tuesday. IST = UTC+5:30.
const ist = (hhmm: string, date = "2026-12-15") => new Date(`${date}T${hhmm}:00+05:30`);

describe("makeDefaultSchedule", () => {
  it("starts at the next quarter hour at least 15 minutes out and ends at 21:00", () => {
    expect(makeDefaultSchedule(ist("10:02"))).toEqual({ timezone: "Asia/Kolkata", startTime: "10:30", endTime: "21:00", days: [2] });
    expect(makeDefaultSchedule(ist("10:00"))).toMatchObject({ startTime: "10:15", endTime: "21:00" });
  });
  it("moves to the next morning when the start would be after 18:00", () => {
    expect(makeDefaultSchedule(ist("20:50"))).toEqual({ timezone: "Asia/Kolkata", startTime: "10:00", endTime: "13:00", days: [3] });
    expect(makeDefaultSchedule(ist("23:55", "2026-12-20"))).toMatchObject({ startTime: "10:00", days: [1] });
  });
});

describe("scheduleStartPassed", () => {
  it("is true only for a single-day schedule today whose start is not in the future", () => {
    const s = { timezone: "Asia/Kolkata", startTime: "10:30", endTime: "21:00", days: [2] };
    expect(scheduleStartPassed(s, ist("10:31"))).toBe(true);
    expect(scheduleStartPassed(s, ist("10:29"))).toBe(false);
    expect(scheduleStartPassed({ ...s, days: [3] }, ist("10:31"))).toBe(false);
    expect(scheduleStartPassed({ ...s, days: [2, 3] }, ist("10:31"))).toBe(false);
  });
});

describe("movePassedStart", () => {
  const s = { timezone: "Asia/Kolkata", startTime: "09:00", endTime: "13:00", days: [2] };
  it("moves only the start and keeps the chosen end and days", () => {
    expect(movePassedStart(s, ist("11:00"))).toEqual({ ...s, startTime: "11:15" });
  });
  it("keeps an evening window that still has room", () => {
    expect(movePassedStart({ ...s, startTime: "17:00", endTime: "21:00" }, ist("17:50"))).toMatchObject({ startTime: "18:15", endTime: "21:00" });
  });
  it("returns null when today's window has no room left", () => {
    expect(movePassedStart(s, ist("12:50"))).toBeNull();
  });
  it("leaves a future start alone", () => {
    expect(movePassedStart(s, ist("08:00"))).toBe(s);
  });
});

describe("firstCallDate", () => {
  const at = (iso: string) => new Date(iso);
  it("is tomorrow when the evening default moves calls to the next day", () => {
    const now = at("2026-12-31T13:00:00Z"); // Thu 18:30 IST
    expect(firstCallDate(makeDefaultSchedule(now), now)).toBe("2027-01-01");
  });
  it("is today while the window is open, else the next picked weekday", () => {
    const s = { timezone: "Asia/Kolkata", startTime: "10:00", endTime: "13:00", days: [4] };
    expect(firstCallDate(s, at("2026-12-31T05:00:00Z"))).toBe("2026-12-31");
    expect(firstCallDate(s, at("2026-12-31T08:00:00Z"))).toBe("2027-01-07");
    expect(firstCallDate({ ...s, days: [1, 6] }, at("2026-12-31T05:00:00Z"))).toBe("2027-01-02");
  });
});
