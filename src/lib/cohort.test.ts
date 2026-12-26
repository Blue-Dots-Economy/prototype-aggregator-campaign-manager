import { describe, expect, it } from "vitest";
import { buildCohort } from "./cohort";
import type { Seeker } from "./my-blue-dots-live.model";

const seeker = (id: string, phone: string) => ({ id, name: id, phone, status: "Pending", role: "", location: "" }) as unknown as Seeker;

describe("buildCohort", () => {
  it("dials each valid mobile once and drops invalid numbers", () => {
    const out = buildCohort(
      [seeker("a", "+91 98765 43210"), seeker("b", "9876543210"), seeker("c", "1234567890"), seeker("d", "7000000001")],
      { intent: "drive" },
    );
    expect(out.map((c) => c.contact_phone)).toEqual(["9876543210", "7000000001"]);
  });
});
