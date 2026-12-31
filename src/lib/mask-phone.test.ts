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
  it("masks numbers read out in other groupings or with a 0 or 0091 prefix", () => {
    for (const n of ["09876543210", "0091 9876543210", "987 654 3210", "98 76 54 32 10", "+91-98765-43210", "9 8 7 6 5 4 3 2 1 0"]) expect(maskPhonesInText(`call ${n} now`)).toBe("call •••••••210 now");
  });
  it("keeps a transcript stored as JSON readable", () => {
    const raw = JSON.stringify([{ role: "user", content: "${contact_phone} = 9876543210\n${contact_name} = Ravi" }, { role: "assistant", content: "Hello" }]);
    expect(JSON.parse(maskPhonesInText(raw))).toEqual([{ role: "user", content: "${contact_phone} = •••••••210\n${contact_name} = Ravi" }, { role: "assistant", content: "Hello" }]);
  });
  it("leaves dates, times, pay and long ids alone", () => {
    for (const t of ["2026-12-08 09:30", "6-12-2026 10:15", "8000 9000", "id 123456789012345", "9 to 6, 15000-20000"]) expect(maskPhonesInText(t)).toBe(t);
  });
});
