import { describe, expect, it } from "vitest";
import { districtTree } from "./district-tree";

const orgs = [
  { id: "o1", name: "Acme Skills", coords: [{ id: "c1", name: "Acme Lucknow" }, { id: "c2", name: "Acme Kanpur" }] },
  { id: "o2", name: "JFC", coords: [{ id: "c3", name: "JFC Lucknow desk" }] },
  { id: "o3", name: "Nowhere Trust", coords: [{ id: "c4", name: "Field team" }] },
];
const where: Record<string, string> = { c1: "Lucknow", c2: "Kanpur", c3: "Lucknow", c4: "other" };
const order: [string, string][] = [["Ghaziabad", "Ghaziabad"], ["Lucknow", "Lucknow"], ["Kanpur", "Kanpur"], ["other", "Other UP"]];
const tree = (needle?: string) => districtTree(orgs, c => where[c.id], order, needle);

describe("districtTree (Group by District)", () => {
  it("splits an organisation across its districts and drops empty districts", () => {
    const t = tree();
    expect(t.map(d => [d.name, d.ids])).toEqual([["Lucknow", ["c1", "c3"]], ["Kanpur", ["c2"]], ["Other UP", ["c4"]]]);
    expect(t[0].orgs.map(o => [o.id, o.ids])).toEqual([["d:Lucknow|o1", ["c1"]], ["d:Lucknow|o2", ["c3"]]]);
    expect(t.every(d => !d.open && d.orgs.every(o => !o.open))).toBe(true);
  });
  it("finds a district by name and keeps everything under it, closed", () => {
    const t = tree("kanp");
    expect(t.map(d => d.name)).toEqual(["Kanpur"]);
    expect(t[0].open).toBe(true);
    expect(t[0].orgs[0]).toMatchObject({ name: "Acme Skills", coords: [{ id: "c2" }], open: false });
  });
  it("finds an organisation by name and keeps all its coordinators there", () => {
    const t = tree("acme skills");
    expect(t.map(d => d.name)).toEqual(["Lucknow", "Kanpur"]);
    expect(t[0].orgs.map(o => o.name)).toEqual(["Acme Skills"]);
    expect(t[0].orgs[0].open).toBe(false);
  });
  it("finds a coordinator, opens its organisation, and keeps the full numbers", () => {
    const t = tree("lucknow desk");
    expect(t).toHaveLength(1);
    expect(t[0].ids).toEqual(["c1", "c3"]);
    expect(t[0].orgs).toEqual([{ id: "d:Lucknow|o2", name: "JFC", ids: ["c3"], coords: [{ id: "c3", name: "JFC Lucknow desk" }], open: true }]);
  });
  it("matches the Other UP label", () => {
    expect(tree("other up").map(d => d.key)).toEqual(["other"]);
  });
});
