import { describe, expect, it } from "vitest";
import { mapReviewRow } from "./review.functions";

describe("review row mapping", () => {
  it("maps the selected phone column to contact_phone", () => {
    expect(mapReviewRow({ call_id: "call-1", phone: "9876543210" }).contact_phone).toBe("9876543210");
  });
});
