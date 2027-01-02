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

  it("leaves a card out rather than stack it on another when the map is too small", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, name: `Market number ${i}`, x: 100 + (i % 3) * 60, y: 120 + Math.floor(i / 3) * 50 }));
    const blocked = [{ l: 0, t: 300, r: 200, b: 400 }];
    const boxes = placeAll(items, 340, 400, blocked);
    expect(boxes.size).toBeLessThan(items.length);
    const placed = [...boxes.values()];
    const touch = (a: (typeof placed)[0], b: (typeof placed)[0]) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) expect(touch(placed[i], placed[j])).toBe(false);
      expect(touch(placed[i], blocked[0])).toBe(false);
    }
  });

  it("never puts a card on another card's line, or a line through a blocked box", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, name: `Market number ${i}`, x: 380 + (i % 4) * 50, y: 240 + Math.floor(i / 4) * 45 }));
    const blocked = [{ l: 0, t: 420, r: 260, b: 600 }, { l: 0, t: 572, r: 900, b: 600 }];
    const boxes = placeAll(items, 900, 600, blocked);
    const hit = (s: number[], b: { l: number; t: number; r: number; b: number }) =>
      Math.min(s[0], s[2]) < b.r && Math.max(s[0], s[2]) > b.l && Math.min(s[1], s[3]) < b.b && Math.max(s[1], s[3]) > b.t;
    for (const p of items) {
      const b = boxes.get(p.id);
      if (!b) continue;
      for (const s of leader(p.x, p.y, b)) for (const z of blocked) expect(hit(s, z)).toBe(false);
      for (const q of items) {
        const c = boxes.get(q.id);
        if (q === p || !c) continue;
        for (const s of leader(p.x, p.y, b)) expect(hit(s, c), `${p.id} line over ${q.id}`).toBe(false);
      }
    }
  });

  it("always gives the chosen market a card, even on a crowded phone-sized map", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    for (let run = 0; run < 12; run++) {
      const items = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, name: `Market number ${i}`, x: 60 + rnd() * 240, y: 80 + rnd() * 300 }));
      const first = items[Math.floor(rnd() * items.length)].id;
      const boxes = placeAll(items, 356, 478, [{ l: 0, t: 420, r: 356, b: 478 }], first);
      expect(boxes.has(first), `run ${run}`).toBe(true);
    }
  });
  it("gives a pin that sits inside a blocked box a card outside it", () => {
    const boxes = placeAll([{ id: "a", name: "Market", x: 100, y: 590 }], 900, 600, [{ l: 0, t: 572, r: 900, b: 600 }]);
    expect(boxes.has("a")).toBe(true);
  });

  it("gives a pin just outside a blocked box a card", () => {
    const boxes = placeAll([{ id: "a", name: "Market", x: 300, y: 571 }], 900, 600, [{ l: 0, t: 572, r: 900, b: 600 }]);
    expect(boxes.has("a")).toBe(true);
  });
  it("keeps the biggest markets' cards when some must go", () => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    for (let run = 0; run < 8; run++) {
      const items = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, name: `Market number ${i}`, x: 60 + rnd() * 240, y: 80 + rnd() * 300 }));
      const boxes = placeAll(items, 356, 478, [{ l: 0, t: 420, r: 356, b: 478 }]);
      expect(boxes.has("m0"), `run ${run}`).toBe(true);
    }
  });

  it("keeps lines off other markets' pins on a roomy map", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, name: `Market number ${i}`, x: 380 + (i % 4) * 50, y: 240 + Math.floor(i / 4) * 45 }));
    const boxes = placeAll(items, 1400, 900, []);
    for (const p of items)
      for (const s of leader(p.x, p.y, boxes.get(p.id)!))
        for (const q of items) {
          if (q === p) continue;
          const onLine = Math.min(s[0], s[2]) - 6 < q.x && Math.max(s[0], s[2]) + 6 > q.x && Math.min(s[1], s[3]) - 6 < q.y && Math.max(s[1], s[3]) + 6 > q.y;
          expect(onLine, `${p.id} line over ${q.id}`).toBe(false);
        }
  });

  it.each(DISTRICTS)("keeps %s lines apart and off pins with the legend, switch and credits in place", (district) => {
    const cs = CENTRES.filter((c) => c.district === district);
    const lat0 = cs.reduce((n, c) => n + c.lat, 0) / cs.length;
    const lng0 = cs.reduce((n, c) => n + c.lng, 0) / cs.length;
    const [w, h] = [927, 598];
    const items = cs.map((c) => ({
      id: c.market_id,
      name: c.market,
      x: w / 2 + (c.lng - lng0) * 111.32 * Math.cos((lat0 * Math.PI) / 180) * 9,
      y: h / 2 - (c.lat - lat0) * 110.57 * 9,
    }));
    const blocked = [
      { l: 12, t: h - 180, r: 236, b: h - 48 },
      { l: w - 200, t: 0, r: w, b: 56 },
      { l: w - 48, t: h - 120, r: w, b: h },
      { l: 0, t: 0, r: 240, b: 64 },
      { l: 0, t: h - 28, r: w, b: h },
    ];
    const boxes = placeAll(items, w, h, blocked);
    const lines = items.filter((p) => boxes.has(p.id)).map((p) => ({ p, segs: leader(p.x, p.y, boxes.get(p.id)!) }));
    let clashes = 0, overPins = 0;
    for (let i = 0; i < lines.length; i++) {
      for (let j = i + 1; j < lines.length; j++)
        for (const a of lines[i].segs) for (const b of lines[j].segs) if (segsClash(a, b)) clashes++;
      for (const s of lines[i].segs)
        for (const q of items)
          if (q !== lines[i].p && Math.min(s[0], s[2]) - 6 < q.x && Math.max(s[0], s[2]) + 6 > q.x && Math.min(s[1], s[3]) - 6 < q.y && Math.max(s[1], s[3]) + 6 > q.y) overPins++;
    }
    expect({ clashes, overPins }).toEqual({ clashes: 0, overPins: 0 });
  });

  it("never lets two lines share a row or cross, whatever the map size (a card is left out instead)", () => {
    let seed = 3;
    const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    for (let run = 0; run < 10; run++) {
      const [w, h] = run % 2 ? [356, 478] : [734, 518];
      const items = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, name: `Market number ${i}`, x: 40 + rnd() * (w - 80), y: 60 + rnd() * (h - 120) }));
      items[1].y = items[0].y; // two markets on the same latitude
      const boxes = placeAll(items, w, h, [{ l: 0, t: h - 28, r: w, b: h }]);
      const segs = items.filter((p) => boxes.has(p.id)).map((p) => ({ p, s: leader(p.x, p.y, boxes.get(p.id)!) }));
      for (let i = 0; i < segs.length; i++) {
        for (let j = i + 1; j < segs.length; j++)
          for (const a of segs[i].s) for (const b of segs[j].s) expect(segsClash(a, b), `run ${run}`).toBe(false);
        for (const a of segs[i].s)
          for (const q of items)
            if (q !== segs[i].p)
              expect(Math.min(a[0], a[2]) - 6 < q.x && Math.max(a[0], a[2]) + 6 > q.x && Math.min(a[1], a[3]) - 6 < q.y && Math.max(a[1], a[3]) + 6 > q.y, `run ${run} over pin`).toBe(false);
      }
    }
  });
  it("keeps a no-card pin in the way of other lines", () => {
    const items = [{ id: "a", name: "Market A", x: 100, y: 300 }, { id: "b", name: "Market B", x: 180, y: 300 }];
    const boxes = placeAll(items, 900, 600, [], undefined, new Set(["b"]));
    expect(boxes.has("b")).toBe(false);
    for (const s of leader(100, 300, boxes.get("a")!))
      expect(Math.min(s[0], s[2]) - 6 < 180 && Math.max(s[0], s[2]) + 6 > 180 && Math.min(s[1], s[3]) - 6 < 300 && Math.max(s[1], s[3]) + 6 > 300).toBe(false);
  });
});
