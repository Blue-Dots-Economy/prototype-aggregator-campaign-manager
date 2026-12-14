import { describe, expect, it } from "vitest";
import { maskEmail, maskPhone, maskPhonesInText } from "./mask-phone";

describe("maskPhone", () => {
  it("keeps only the last 3 digits", () => {
    expect(maskPhone("9876543210")).toBe("•••••••210");
    expect(maskPhone("+91 98765 43210")).toBe("•••••••210");
  });
  it("returns empty for nothing", () => {
    expect(maskPhone("")).toBe("");
    expect(maskPhone(null)).toBe("");
    expect(maskPhone(undefined)).toBe("");
  });
});

describe("maskEmail", () => {
  it("keeps the first letter and the domain", () => {
    expect(maskEmail("ravi.sharma@example.com")).toBe("r•••@example.com");
    expect(maskEmail("not-an-email")).toBe("");
    expect(maskEmail(null)).toBe("");
  });
});

describe("maskPhonesInText", () => {
  it("masks the context phone and any mobile number in a transcript", () => {
    expect(maskPhonesInText("${contact_phone} = +91 98765 43210\n${contact_name} = Ravi")).toBe("${contact_phone} = •••••••210\n${contact_name} = Ravi");
    expect(maskPhonesInText("User: my number is 9876543210 ok")).toBe("User: my number is •••••••210 ok");
    expect(maskPhonesInText("salary 15000 per month")).toBe("salary 15000 per month");
  });
});
