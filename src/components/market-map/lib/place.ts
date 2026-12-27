// Where each market's card goes on the map, and the right-angle line from its pin.
// Market cards are placed so nothing touches: not another card, not a pin, not the legend or map controls, and a
// card's line never runs through another card. Each market (biggest first) takes the nearest free spot on rings
// around its pin. All maths is in container px (what the user sees).
export type Box = { l: number; t: number; r: number; b: number; h?: boolean };
const GAP = 12; // minimum clear space around every card
export const CARD_H = 42;
const cardW = (name: string) => Math.max(120, name.length * 7.4 + 24);
const RINGS = [56, 84, 116, 150, 190, 236, 290, 350];
const ANGLES = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
const hits = (a: Box, b: Box, pad = 0) =>
  a.l < b.r + pad && a.r > b.l - pad && a.t < b.b + pad && a.b > b.t - pad;
// Right-angle line from the pin to its card. Default: up or down to the card's level, then across to its near edge
// (or straight in if the card is above or below). With box.h: across first, then up or down into the card.
export function leader(px: number, py: number, c: Box) {
  const cy = (c.t + c.b) / 2;
  if (c.h) {
    const cx = (c.l + c.r) / 2;
    if (py >= c.t && py <= c.b) return [[px, py, px < c.l ? c.l : c.r, py]];
    return [
      [px, py, cx, py],
      [cx, py, cx, py < c.t ? c.t : c.b],
    ];
  }
  if (px >= c.l && px <= c.r) return [[px, py, px, py < c.t ? c.t : c.b]];
  const ex = px < c.l ? c.l : c.r;
  return [
    [px, py, px, cy],
    [px, cy, ex, cy],
  ];
}
const segHitsBox = ([x1, y1, x2, y2]: number[], b: Box) =>
  hits(
    { l: Math.min(x1, x2), t: Math.min(y1, y2), r: Math.max(x1, x2), b: Math.max(y1, y2) },
    b,
    2,
  );
const segsCross = (a: number[], b: number[]) => {
  const [h, v] = a[1] === a[3] ? [a, b] : [b, a];
  if (h[1] !== h[3] || v[0] !== v[2]) return false; // only a horizontal and a vertical can cross
  return (
    v[0] > Math.min(h[0], h[2]) &&
    v[0] < Math.max(h[0], h[2]) &&
    h[1] > Math.min(v[1], v[3]) &&
    h[1] < Math.max(v[1], v[3])
  );
};
// Two lines clash when they cross, or run along each other (same direction, within 5 px, overlapping).
export const segsClash = (a: number[], b: number[]) => {
  if (segsCross(a, b)) return true;
  const ah = a[1] === a[3],
    bh = b[1] === b[3];
  if (ah !== bh) return false;
  const [i, j] = ah ? [1, 0] : [0, 1]; // fixed axis, running axis
  if (Math.abs(a[i] - b[i]) >= 5) return false;
  return (
    Math.min(Math.max(a[j], a[j + 2]), Math.max(b[j], b[j + 2])) >
    Math.max(Math.min(a[j], a[j + 2]), Math.min(b[j], b[j + 2]))
  );
};
type Item = { id: string; name: string; x: number; y: number };

// Places the cards in the given order. `bad` counts markets whose line had to clash or cross something.
function layout(items: Item[], order: Item[], w: number, h: number, blocked: Box[]) {
  let bad = 0;
  const cards: Box[] = [];
  const lines: number[][] = [];
  const pins = items.map((p): Box => ({ l: p.x - 8, t: p.y - 8, r: p.x + 8, b: p.y + 8 }));
  const out = new Map<string, Box>();
  for (const p of order) {
    const cw = cardW(p.name);
    let best = null as { box: Box; cost: number } | null;
    // level 2: no line clashes and no line over a pin; 1: lines only keep off cards; 0: anything free of cards.
    const tryAt = (cx: number, cy: number, dist: number, level: number) => {
      const base = { l: cx - cw / 2, t: cy - CARD_H / 2, r: cx + cw / 2, b: cy + CARD_H / 2 };
      if (base.l < 8 || base.t < 8 || base.r > w - 8 || base.b > h - 8) return;
      if (
        cards.some((c) => hits(base, c, GAP)) ||
        pins.some((q) => hits(base, q, GAP / 2)) ||
        blocked.some((z) => hits(base, z, GAP))
      )
        return;
      for (const across of [false, true]) {
        const box: Box = { ...base, h: across };
        const segs = leader(p.x, p.y, box);
        if (level >= 1 && segs.some((s) => cards.some((c) => segHitsBox(s, c)))) continue;
        if (
          level >= 2 &&
          (segs.some((s) => lines.some((l) => segsClash(s, l))) ||
            segs.some((s) => pins.some((q, k) => items[k] !== p && segHitsBox(s, q))))
        )
          continue;
        const crossings = segs.reduce((n, s) => n + lines.filter((l) => segsClash(s, l)).length, 0);
        const cost = dist + crossings * 120 + (cy > p.y ? 8 : 0) + (across ? 4 : 0); // nearest wins; crossings and "below" cost extra
        if (!best || cost < best.cost) best = { box, cost };
      }
    };
    // Best spot first: lines clash with nothing. Then relax: lines off cards only, then anything free of cards.
    // Near rings first; on a small or crowded map, search the whole map.
    let found = -1;
    for (const level of [2, 1, 0]) {
      if (best) break;
      found = level;
      for (const r of RINGS)
        for (const a of ANGLES) tryAt(p.x + r * Math.cos(a), p.y - r * Math.sin(a), r, level);
      if (best) break;
      for (let cy = 8 + CARD_H / 2; cy <= h - 8 - CARD_H / 2; cy += 10)
        for (let cx = 8 + cw / 2; cx <= w - 8 - cw / 2; cx += 10)
          tryAt(cx, cy, Math.hypot(cx - p.x, cy - p.y), level);
    }
    if (!best || found < 2) bad++;
    // Nowhere fully free (tiny map): take the on-screen spot that overlaps other things the least.
    if (!best) {
      const area = (a: Box, b: Box) =>
        Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) *
        Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
      for (let cy = 8 + CARD_H / 2; cy <= h - 8 - CARD_H / 2; cy += 10)
        for (let cx = 8 + cw / 2; cx <= w - 8 - cw / 2; cx += 10) {
          const box = { l: cx - cw / 2, t: cy - CARD_H / 2, r: cx + cw / 2, b: cy + CARD_H / 2 };
          const cost =
            [...cards, ...blocked].reduce((n, z) => n + area(box, z), 0) * 10 +
            Math.hypot(cx - p.x, cy - p.y);
          if (!best || cost < best.cost) best = { box, cost };
        }
    }
    const box = best?.box ?? {
      l: p.x - cw / 2,
      t: p.y - 56 - CARD_H / 2,
      r: p.x + cw / 2,
      b: p.y - 56 + CARD_H / 2,
    };
    cards.push(box);
    lines.push(...leader(p.x, p.y, box));
    out.set(p.id, box);
  }
  return { out, bad };
}

/**
 * Cards for every market, biggest first. If that order leaves a line clashing with another, try other orders
 * (the most crowded pins first, then the ones nearest the middle first) and keep the cleanest.
 */
export function placeAll(items: Item[], w: number, h: number, blocked: Box[]) {
  const mx = items.reduce((n, p) => n + p.x, 0) / (items.length || 1);
  const my = items.reduce((n, p) => n + p.y, 0) / (items.length || 1);
  const crowd = (p: Item) => items.filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < 90).length;
  const orders = [
    items,
    [...items].sort((a, b) => crowd(b) - crowd(a)),
    [...items].sort((a, b) => Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my)),
    [...items].reverse(),
  ];
  let best: ReturnType<typeof layout> | null = null;
  for (const order of orders) {
    const l = layout(items, order, w, h, blocked);
    if (!best || l.bad < best.bad) best = l;
    if (!best.bad) break;
  }
  return best!.out;
}
