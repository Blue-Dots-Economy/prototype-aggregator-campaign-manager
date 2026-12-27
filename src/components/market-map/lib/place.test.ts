import { describe, expect, it } from "vitest";
import { CENTRES, DISTRICTS } from "../markets";
import { leader, placeAll, segsClash } from "./place";

describe("placeAll", () => {
  it("gives crowded pins cards whose lines never clash", () => {
    // Ten pins about 50 px apart (a district seen from far out) on a 900 x 600 map.
    const items = Array.from({ length: 10 }, (_, i) => ({
      id: `m${i}`,
      name: `Market number ${i}`,
      x: 380 + (i % 4) * 50,
      y: 240 + Math.floor(i / 4) * 45,
    }));
    const boxes = placeAll(items, 900, 600, []);
    const lines = items.map((p) => leader(p.x, p.y, boxes.get(p.id)!));
    for (let i = 0; i < lines.length; i++)
      for (let j = i + 1; j < lines.length; j++)
        for (const a of lines[i])
          for (const b of lines[j]) expect(segsClash(a, b), `${i} vs ${j}`).toBe(false);
  });

  it.each(DISTRICTS)("keeps %s lines apart at a typical zoom", (district) => {
    const cs = CENTRES.filter((c) => c.district === district);
    const lat0 = cs.reduce((n, c) => n + c.lat, 0) / cs.length;
    const lng0 = cs.reduce((n, c) => n + c.lng, 0) / cs.length;
    // About 9 px per km, centred on a 1000 x 600 map.
    const items = cs.map((c) => ({
      id: c.market_id,
      name: c.market,
      x: 500 + (c.lng - lng0) * 111.32 * Math.cos((lat0 * Math.PI) / 180) * 9,
      y: 300 - (c.lat - lat0) * 110.57 * 9,
    }));
    const boxes = placeAll(items, 1000, 600, []);
    const lines = items.map((p) => leader(p.x, p.y, boxes.get(p.id)!));
    let clashes = 0;
    for (let i = 0; i < lines.length; i++)
      for (let j = i + 1; j < lines.length; j++)
        for (const a of lines[i]) for (const b of lines[j]) if (segsClash(a, b)) clashes++;
    expect(clashes).toBe(0);
  });
});
