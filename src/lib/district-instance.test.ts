import { describe, expect, it } from "vitest";
import { instanceOf } from "./district-instance";

describe("instanceOf", () => {
  it("maps every known district spelling", () => {
    for (const d of ["Ghaziabad", "ghaziabad ", "GZB", "UP", "up", "Uttar Pradesh"]) expect(instanceOf(d)).toBe("UP");
    for (const d of ["Hubli-Dharwad", "Hubli", "Dharwad", "Karnataka", "KA", "ka"]) expect(instanceOf(d)).toBe("KA");
  });
  it("returns null for unknown or empty districts", () => {
    for (const d of ["", null, undefined, "Delhi", "Kanpur", "upper", "kab"]) expect(instanceOf(d)).toBeNull();
  });
});
