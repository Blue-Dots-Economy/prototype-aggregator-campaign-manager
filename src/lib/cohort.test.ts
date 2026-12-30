import { describe, expect, it } from "vitest";
import { buildCohort } from "./cohort";
import type { Seeker } from "./my-blue-dots-live.model";

const seeker = (id: string, phone: string) => ({ id, name: id, phone, status: "Pending", role: "", location: "" }) as unknown as Seeker;

describe("buildCohort", () => {
  it("selects nobody for an empty status list and leaves undefined unfiltered", () => {
    const rows = [seeker("a", "7000000001")];
    expect(buildCohort(rows, { intent: "drive", profileStatuses: [] })).toEqual([]);
    expect(buildCohort(rows, { intent: "drive" })).toHaveLength(1);
    expect(buildCohort(rows, { intent: "drive", profileStatuses: ["Pending"] })).toHaveLength(1);
    expect(buildCohort(rows, { intent: "drive", profileStatuses: ["Active"] })).toEqual([]);
  });
  it("dials each valid mobile once and drops invalid numbers", () => {
    const out = buildCohort(
      [seeker("a", "+91 98765 43210"), seeker("b", "9876543210"), seeker("c", "1234567890"), seeker("d", "7000000001")],
      { intent: "drive" },
    );
    expect(out.map((c) => c.contact_phone)).toEqual(["9876543210", "7000000001"]);
  });
});
