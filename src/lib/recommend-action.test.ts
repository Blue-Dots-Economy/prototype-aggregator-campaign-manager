import { describe, expect, it } from "vitest";
import { recommendAction } from "./my-blue-dots-live.model";

const checks = (missing: string[]) => ["Role", "Age", "Education", "Experience", "Location"].map((label) => ({ label, passed: !missing.includes(label), value: "" }));
const base = { profileSignal: "Strong" as const, pending: 0, status: "Active" as const, applications: 2, profileFieldChecks: checks([]) };

describe("recommendAction", () => {
  it("weak profile wins over pending", () => {
    expect(recommendAction({ ...base, profileSignal: "Weak", pending: 3, profileFieldChecks: checks(["Role", "Age"]) }).label).toBe("Complete profile: Role, Age");
  });
  it("pending applications", () => {
    expect(recommendAction({ ...base, pending: 1 }).label).toBe("Follow up on 1 pending application");
    expect(recommendAction({ ...base, pending: 2 }).label).toBe("Follow up on 2 pending applications");
  });
  it("new with no applications", () => expect(recommendAction({ ...base, status: "New", applications: 0 }).label).toBe("Share matching jobs"));
  it("at risk", () => expect(recommendAction({ ...base, status: "At Risk" }).label).toBe("Nudge to apply again"));
  it("inactive beats moderate", () => expect(recommendAction({ ...base, status: "Inactive", profileSignal: "Moderate" }).label).toBe("Win-back call"));
  it("moderate active", () => expect(recommendAction({ ...base, profileSignal: "Moderate", profileFieldChecks: checks(["Education"]) }).label).toBe("Complete profile: Education"));
  it("otherwise none", () => expect(recommendAction(base).label).toBe("No action needed"));
});
