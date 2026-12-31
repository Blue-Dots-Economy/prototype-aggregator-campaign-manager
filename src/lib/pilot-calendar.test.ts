import { describe, expect, it } from "vitest";
import { agendaOrder, istToday, monthEnd, monthGrid, needsAttention, requestDay, requestKind, shiftMonth, startTime, type RequestRow } from "./pilot-calendar";

const row = (p: Partial<RequestRow>): RequestRow => ({ program: "kkb", region: null,
  id: "r", status: "pending", campaign_date: null, campaign_type: null, batch_name: "b", agent_name: null,
  contact_count: 0, batch_id: null, schedule: null, ...p,
});

describe("pilot calendar dates", () => {
  it("gives today in IST", () => {
    expect(istToday(new Date("2026-12-16T18:29:00Z"))).toBe("2026-12-16");
    expect(istToday(new Date("2026-12-16T18:31:00Z"))).toBe("2026-12-17");
  });
  it("shifts months across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
  });
  it("pads the month to whole Mon–Sun weeks", () => {
    const g = monthGrid("2026-12"); // 1 Dec 2026 is a Tuesday
    expect(g.length % 7).toBe(0);
    expect(g[0]).toBeNull();
    expect(g[1]).toBe("2026-12-01");
    expect(g.filter(Boolean)).toHaveLength(31);
  });
  it("puts upcoming days first, then past days latest first", () => {
    expect(agendaOrder(["2026-12-01", "2026-12-20", "2026-12-16", "2026-12-10"], "2026-12-16"))
      .toEqual(["2026-12-16", "2026-12-20", "2026-12-10", "2026-12-01"]);
  });
});

describe("pilot calendar requests", () => {
  it("maps statuses to chips", () => {
    expect(requestKind(row({ status: "pending" }))).toBe("planned");
    expect(requestKind(row({ status: "approved", batch_id: "b1" }))).toBe("scheduled");
    expect(requestKind(row({ status: "approved", schedule: { start_time: "10:00" } }))).toBe("scheduled");
    expect(requestKind(row({ status: "approved" }))).toBe("planned");
    expect(requestKind(row({ status: "something_new" }))).toBe("planned");
    expect(requestKind(row({ status: "declined" }))).toBeNull();
  });
  it("reads day and start time defensively", () => {
    expect(requestDay(row({ campaign_date: "2026-12-05" }))).toBe("2026-12-05");
    expect(requestDay(row({ campaign_date: "Day 3" }))).toBeNull();
    expect(startTime({ start_time: "09:30" })).toBe("09:30");
    expect(startTime(null)).toBeNull();
  });
  it("lists overdue pending requests, then undated ones", () => {
    const rows = [
      row({ id: "future", campaign_date: "2026-12-20" }),
      row({ id: "late", campaign_date: "2026-12-02" }),
      row({ id: "today", campaign_date: "2026-12-16" }),
      row({ id: "nodate" }),
      row({ id: "approved", status: "approved", campaign_date: "2026-12-01" }),
    ];
    expect(needsAttention(rows, "2026-12-16").map((r) => r.id)).toEqual(["late", "today", "nodate"]);
  });
});
