import { describe, expect, it } from "vitest";
import { coordinatorLabel, maskCoordinatorName } from "./mask-name";

describe("maskCoordinatorName", () => {
  it("keeps the first 3 letters of each word and masks the rest", () => {
    expect(maskCoordinatorName("Abhishek Gaddi")).toBe("Abhxxx Gadxxx");
  });
  it("converts source-masked names to the xxx form", () => {
    expect(maskCoordinatorName("Abh*** Gad***")).toBe("Abhxxx Gadxxx");
    expect(maskCoordinatorName("Sha*** P***")).toBe("Shaxxx Pxxx");
  });
  it("masks short words and remains stable when applied twice", () => {
    expect(maskCoordinatorName("Ram Lal")).toBe("Rxxx Lxxx");
    expect(maskCoordinatorName("Rxxx Lxxx")).toBe("Rxxx Lxxx");
    expect(maskCoordinatorName(maskCoordinatorName("Abhishek Gaddi"))).toBe("Abhxxx Gadxxx");
  });
  it("returns null for blank names", () => {
    expect(maskCoordinatorName("  ")).toBeNull();
    expect(maskCoordinatorName(null)).toBeNull();
  });
});
describe("coordinatorLabel", () => {
  it("falls back to the last 4 of the id", () => {
    expect(coordinatorLabel("org_0b7260d7-19c2-4d38-8488-461c8c209a23", null)).toBe("Coordinator · 9a23");
  });
});
