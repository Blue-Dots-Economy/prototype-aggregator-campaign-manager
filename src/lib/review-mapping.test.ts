import { describe, expect, it } from "vitest";
import { mapReviewRow } from "./review.functions";

describe("review row mapping", () => {
  it("never sends the phone number to the browser", () => {
    expect(mapReviewRow({ call_id: "call-1", phone: "9876543210" })).not.toHaveProperty("contact_phone");
  });
  it("falls back to the campaign date when the list row has no data", () => {
    expect(mapReviewRow({ call_id: "c", campaign_date: "2026-12-10" }).call_datetime_ist).toBe("2026-12-10");
    expect(mapReviewRow({ call_id: "c", campaign_date: "2026-12-10", data: { call_datetime_ist: "2026-12-10 14:05:00" } }).call_datetime_ist).toBe("2026-12-10 14:05:00");
  });
});
