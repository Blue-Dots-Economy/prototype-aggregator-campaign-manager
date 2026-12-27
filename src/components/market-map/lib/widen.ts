import type { Feature, MultiPolygon, Polygon, Position } from "geojson";

type Geom = Feature<Polygon | MultiPolygon>;

const M_PER_DEG = 111_320;

/**
 * Pushes every edge of a polygon `metres` outward (mitred corners, capped at twice the distance).
 * Stands in for @turf/buffer, whose geometry engine is ~65 KB gzip, for the few metres the
 * market-area border widens by: at that size the drawn line is the same.
 * shortcut: assumes edges much longer than `metres` (true for market areas); not a general buffer.
 */
export function widen<G extends Geom>(g: G, metres: number): G {
  const polys = g.geometry.type === "Polygon" ? [g.geometry.coordinates] : g.geometry.coordinates;
  const out = polys.map((poly) => poly.map((ring, i) => widenRing(ring, metres, i === 0)));
  const geometry =
    g.geometry.type === "Polygon"
      ? { type: "Polygon" as const, coordinates: out[0] }
      : { type: "MultiPolygon" as const, coordinates: out };
  return { ...g, geometry };
}

function widenRing(ring: Position[], d: number, outer: boolean): Position[] {
  const pts = ring.slice(0, -1); // GeoJSON rings repeat the first point at the end
  const n = pts.length;
  if (n < 3) return ring;
  // Local flat metres around the ring's first point (fine over a district).
  const [lng0, lat0] = pts[0];
  const kx = M_PER_DEG * Math.cos((lat0 * Math.PI) / 180);
  const xy = pts.map(([lng, lat]) => [(lng - lng0) * kx, (lat - lat0) * M_PER_DEG]);
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[(i + 1) % n];
    area2 += x1 * y2 - x2 * y1;
  }
  // Outward from the polygon: right of a counter-clockwise outer ring, into a hole.
  const s = area2 > 0 === outer ? 1 : -1;
  const normal = (a: number[], b: number[]) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [(s * dy) / len, (-s * dx) / len];
  };
  const moved = xy.map((p, i) => {
    const n1 = normal(xy[(i - 1 + n) % n], p);
    const n2 = normal(p, xy[(i + 1) % n]);
    const c = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    // Mitre: the point d from both edges; a near-reversal falls back to the first edge's normal.
    let vx = c < 1e-9 ? n1[0] * d : (d * (n1[0] + n2[0])) / c;
    let vy = c < 1e-9 ? n1[1] * d : (d * (n1[1] + n2[1])) / c;
    const len = Math.hypot(vx, vy);
    if (len > 2 * d) {
      vx *= (2 * d) / len;
      vy *= (2 * d) / len;
    }
    return [lng0 + (p[0] + vx) / kx, lat0 + (p[1] + vy) / M_PER_DEG];
  });
  return [...moved, moved[0]];
}
