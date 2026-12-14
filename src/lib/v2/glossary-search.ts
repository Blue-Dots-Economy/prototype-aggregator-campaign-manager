import type { Term } from "@/lib/glossary";

/** Terms matching every word of `query` (any text field, any case), grouped by area in source order. */
export function groupTerms(terms: readonly Term[], query: string): Array<[string, Term[]]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const areas = new Map<string, Term[]>();
  for (const t of terms) {
    const text = [t.id, t.label, t.area, t.meaning, t.definition, t.formula, t.excludes].join(" ").toLowerCase();
    if (!words.every((w) => text.includes(w))) continue;
    areas.set(t.area, [...(areas.get(t.area) ?? []), t]);
  }
  return [...areas];
}
