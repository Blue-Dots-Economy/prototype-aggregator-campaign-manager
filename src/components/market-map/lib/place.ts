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

// Places the cards in the given order. A line never crosses or runs along another line and never runs over another
// pin: a card with no such spot is left out (its pin stays). `bad` weighs the cards left out, biggest worst.
function layout(items: Item[], order: Item[], w: number, h: number, blocked: Box[]) {
  let bad = 0;
  const cards: Box[] = [];
  const lines: number[][] = [];
  const pins = items.map((p): Box => ({ l: p.x - 8, t: p.y - 8, r: p.x + 8, b: p.y + 8 }));
  const out = new Map<string, Box>();
  for (const p of order) {
    const cw = cardW(p.name);
    let best = null as { box: Box; cost: number } | null;
    // A pin under the credits or a control still gets a card: its own line may start inside that box.
    // (2 px slack, as segHitsBox pads boxes by 2 px.)
    const keepOff = blocked.filter((z) => !(p.x >= z.l - 2 && p.x <= z.r + 2 && p.y >= z.t - 2 && p.y <= z.b + 2));
    const tryAt = (cx: number, cy: number, dist: number) => {
      const base = { l: cx - cw / 2, t: cy - CARD_H / 2, r: cx + cw / 2, b: cy + CARD_H / 2 };
      if (base.l < 8 || base.t < 8 || base.r > w - 8 || base.b > h - 8) return;
      if (
        cards.some((c) => hits(base, c, GAP)) ||
        pins.some((q) => hits(base, q, GAP / 2)) ||
        blocked.some((z) => hits(base, z, GAP)) ||
        lines.some((l) => segHitsBox(l, base)) // never on top of a line already drawn
      )
        return;
      for (const across of [false, true]) {
        const box: Box = { ...base, h: across };
        const segs = leader(p.x, p.y, box);
        // Lines keep off cards and off the legend, credits and controls.
        if (segs.some((s) => cards.some((c) => segHitsBox(s, c)) || keepOff.some((z) => segHitsBox(s, z)))) continue;
        // A crossing, or a line over another market's pin, makes it unclear which card is whose: never allowed.
        if (segs.some((s) => lines.some((l) => segsClash(s, l)) || pins.some((q, k) => items[k] !== p && segHitsBox(s, q)))) continue;
        const cost = dist + (cy > p.y ? 8 : 0) + (across ? 4 : 0); // nearest wins; "below" and across-first cost a little
        if (!best || cost < best.cost) best = { box, cost };
      }
    };
    // Near rings first; on a small or crowded map, search the whole map.
    for (const r of RINGS) for (const a of ANGLES) tryAt(p.x + r * Math.cos(a), p.y - r * Math.sin(a), r);
    if (!best)
      for (let cy = 8 + CARD_H / 2; cy <= h - 8 - CARD_H / 2; cy += 10)
        for (let cx = 8 + cw / 2; cx <= w - 8 - cw / 2; cx += 10) tryAt(cx, cy, Math.hypot(cx - p.x, cy - p.y));
    // Nowhere free of other cards (a phone-sized map): leave this market's card out rather than stack it. A bigger
    // market costs more to leave out, so the cards that stay are the biggest (items come biggest first).
    if (!best) {
      bad += 100 * (items.length - items.indexOf(p));
      continue;
    }
    const box = best.box;
    cards.push(box);
    lines.push(...leader(p.x, p.y, box));
    out.set(p.id, box);
  }
  return { out, bad };
}

/**
 * Cards for every market that has room, biggest first; a market missing from the result got no card. If that order leaves a line clashing with another, try other orders
 * (the most crowded pins first, then the ones nearest the middle first) and keep the cleanest.
 */
/** `skip`: markets that get no card but whose pins lines must still avoid (pins hidden under a control). */
export function placeAll(items: Item[], w: number, h: number, blocked: Box[], first?: string, skip?: Set<string>) {
  const mx = items.reduce((n, p) => n + p.x, 0) / (items.length || 1);
  const my = items.reduce((n, p) => n + p.y, 0) / (items.length || 1);
  const crowd = (p: Item) => items.filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < 90).length;
  // `first` (the market the page is about) is placed first in every order, so it always has the most room.
  const lead = items.filter((p) => p.id === first);
  const others = items.filter((p) => p.id !== first && !skip?.has(p.id));
  const orders = [
    others,
    [...others].sort((a, b) => crowd(b) - crowd(a)),
    [...others].sort((a, b) => Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my)),
    [...others].reverse(),
  ].map((o) => [...lead, ...o]);
  // Still a card left out: also try each market first in turn (it gets the most room).
  orders.push(...others.map((p) => [...lead, p, ...others.filter((q) => q !== p)]));
  let best: ReturnType<typeof layout> | null = null;
  for (const order of orders) {
    const l = layout(items, order, w, h, blocked);
    if (!best || l.bad < best.bad) best = l;
    if (!best.bad) break;
  }
  return best!.out;
}
