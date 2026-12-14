import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TERMS, termOf } from "./glossary";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("glossary", () => {
  it("every term is complete and unique", () => {
    const ids = new Set<string>();
    for (const t of TERMS) {
      expect(ids.has(t.id), `duplicate id ${t.id}`).toBe(false);
      ids.add(t.id);
      expect(t.label.trim(), t.id).not.toBe("");
      expect(t.meaning.trim().length, `${t.id} meaning`).toBeGreaterThan(10);
      expect(t.definition.trim().length, `${t.id} definition`).toBeGreaterThan(20);
      expect(t.area.trim(), t.id).not.toBe("");
    }
  });

  it("every term id used in the app exists", () => {
    const tag = /<(?:MetricCard|TermLabel)\b[^>]*?\b(?:term|id)="([a-z0-9-]+)"/g;
    for (const f of files("src")) {
      for (const m of readFileSync(f, "utf8").matchAll(tag)) {
        expect(termOf(m[1]), `${f}: unknown term "${m[1]}"`).toBeDefined();
      }
    }
  });

  it("every term is shown somewhere in the app", () => {
    const app = files("src").filter((f) => !f.endsWith("glossary.tsx")).map((f) => readFileSync(f, "utf8")).join("\n");
    for (const t of TERMS) expect(app.includes(`"${t.id}"`), `term "${t.id}" is not used on any page`).toBe(true);
  });
});
