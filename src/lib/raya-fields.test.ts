import { describe, expect, it } from "vitest";
import { fieldsOf, locationFlags } from "./raya-fields";

describe("fieldsOf", () => {
  it("keeps short answers and drops private values while retaining location flags", () => {
    expect(fieldsOf({
      "Jobs shown (whether jobs were presented)": true,
      seeker_name: "Private Name",
      phone: "9876543210",
      contact_id: "contact-1",
      pin_code: "560001",
      home_area: "Hubli",
      nearest_landmark: "Central station",
    })).toEqual({
      jobs_shown: "Yes",
      loc_pin: "Yes",
      loc_area: "Yes",
      loc_near: "Yes",
    });
  });

  it("trims description suffixes and normalizes scalar values", () => {
    expect(fieldsOf({
      "Ready for interview (reasoning)": "Yes",
      applications_count: 2,
      applied_to_job: false,
    })).toEqual({ ready_for_interview: "Yes", applications_count: "2", applied_to_job: "No" });
  });

  it("drops empty, NA, long, and date-like values", () => {
    expect(fieldsOf({
      keep: "short",
      empty: " ",
      na: "NA",
      slash_na: "n/a",
      null_text: "null",
      long: "x".repeat(41),
      date: "2026-12-14T10:00:00Z",
      object: { ignored: true },
    })).toEqual({ keep: "short" });
  });

  it("returns null when no public short answer remains, including location-only output", () => {
    expect(fieldsOf({ seeker_name: "Private", pin_code: "560001" })).toBeNull();
    expect(fieldsOf({})).toBeNull();
  });

  it("records Yes and No location flags, including an invalid pincode", () => {
    expect(locationFlags({ pin_code: "01234", home_area: "unknown", landmark: "Bus stop" }))
      .toEqual({ loc_pin: "No", loc_area: "No", loc_near: "Yes" });
    expect(fieldsOf({ jobs_shown: "No", pin_code: "560001", home_area: "Dharwad" }))
      .toEqual({ jobs_shown: "No", loc_pin: "Yes", loc_area: "Yes" });
  });
});

it.each(["pincode", "pin", "mobile", "number", "whatsapp", "email"])("never retains private %s", (key) => {
  expect(fieldsOf({ jobs_shown: true, [key]: "560001" })).toEqual({ jobs_shown: "Yes", ...(key === "pincode" ? { loc_pin: "Yes" } : {}) });
});

it("keeps privacy-safe location flags while rejecting raw pin", () => {
  expect(fieldsOf({ jobs_shown: true, loc_pin: "Yes", pin: "560001" })).toEqual({ jobs_shown: "Yes", loc_pin: "Yes" });
});
