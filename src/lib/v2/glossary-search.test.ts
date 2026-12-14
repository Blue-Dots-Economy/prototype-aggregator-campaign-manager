import { describe, expect, it } from "vitest";
import { groupTerms } from "./glossary-search";
import { TERMS, type Term } from "@/lib/glossary";

const t = (id: string, area: string, label: string, meaning = "", definition = ""): Term =>
  ({ id, area, label, meaning, definition, source: "raya" });

describe("groupTerms", () => {
  const terms = [t("a", "Calls", "Pickup rate", "Share answered"), t("b", "Calls", "Calls"), t("c", "Registry", "Live seekers", "People looking for work")];
  it("groups by area in first-seen order", () => {
    expect(groupTerms(terms, "").map(([area, list]) => [area, list.map((x) => x.id)])).toEqual([["Calls", ["a", "b"]], ["Registry", ["c"]]]);
  });
  it("matches every word, in any field, ignoring case", () => {
    expect(groupTerms(terms, "LOOKING work").map(([a]) => a)).toEqual(["Registry"]);
    expect(groupTerms(terms, "share rate")[0][1].map((x) => x.id)).toEqual(["a"]);
    expect(groupTerms(terms, "nothing here")).toEqual([]);
  });
  it("keeps every real term when the search is empty", () => {
    expect(groupTerms(TERMS, " ").flatMap(([, l]) => l).length).toBe(TERMS.length);
  });
});
