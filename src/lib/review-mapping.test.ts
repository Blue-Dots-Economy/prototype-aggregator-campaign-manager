import { describe, expect, it } from "vitest";
import { mapReviewRow } from "./review.functions";

describe("review row mapping", () => {
  it("never sends the phone number to the browser", () => {
    expect(mapReviewRow({ call_id: "call-1", phone: "9876543210" })).not.toHaveProperty("contact_phone");
  });
});
