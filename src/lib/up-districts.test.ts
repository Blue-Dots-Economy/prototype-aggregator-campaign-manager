import { describe, expect, it } from "vitest";
import { coordinatorDistricts, upDistrictOf } from "./district-extras.model";

describe("upDistrictOf", () => {
  it("names the UP district in English or Hindi, any case", () => {
    expect(upDistrictOf("GHAZIABAD")).toBe("Ghaziabad");
    expect(upDistrictOf("Indirapuram, Ghaziabad")).toBe("Ghaziabad");
    expect(upDistrictOf("Greater Noida")).toBe("Noida");
    expect(upDistrictOf("लखनऊ")).toBe("Lucknow");
    expect(upDistrictOf("Banaras")).toBe("Varanasi");
    expect(upDistrictOf("Kanpur Nagar")).toBe("Kanpur");
  });
  it("gives null for places outside the list", () => {
    expect(upDistrictOf("Mumbai")).toBeNull();
    expect(upDistrictOf("UP")).toBeNull();
    expect(upDistrictOf(null)).toBeNull();
  });
});

describe("coordinatorDistricts", () => {
  it("takes the district most QR links name, then the QR location", () => {
    const links = [
      { coordinator_org_id: "c1", district: "Lucknow" }, { coordinator_org_id: "c1", district: "Lucknow" }, { coordinator_org_id: "c1", district: "Kanpur" },
      { coordinator_org_id: "c2", district: "Test" }, { coordinator_org_id: null, district: "Jhansi" },
    ];
    expect(coordinatorDistricts(links, new Map([["c1", "Ghaziabad"], ["c2", "Noida"]]))).toEqual({ c1: "Lucknow", c2: "Noida" });
  });
});
