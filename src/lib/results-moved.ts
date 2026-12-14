import type { AgentRow } from "./results.types";

/** One bot's part in a headline number's change, and the before/now behind it. */
export type Driver = {
  agent: string;
  /** Its part of the change: calls, or percentage points of the rate. Parts add up to the change. */
  part: number;
  before: { n: number; base: number };
  now: { n: number; base: number };
};

export type Move = {
  metric: string;
  /** "count": calls; "rate": a share, compared in percentage points. */
  kind: "count" | "rate";
  /** What a rate is of, e.g. "outbound calls". */
  of?: string;
  before: number;
  now: number;
  /** now - before: calls, or percentage points for a rate. */
  change: number;
  /** Largest parts first (either direction), at most 3. */
  drivers: Driver[];
};

type Get = (a: AgentRow) => number;
const TOP = 3;

function byAgent(now: AgentRow[], before: AgentRow[]) {
  const names = [...new Set([...now, ...before].map((a) => a.agent))];
  const find = (rows: AgentRow[], name: string) => rows.find((a) => a.agent === name);
  return names.map((name) => ({ name, now: find(now, name), before: find(before, name) }));
}

const top = (ds: Driver[]) =>
  ds
    .filter((d) => Math.abs(d.part) > 1e-9)
    .sort((a, b) => Math.abs(b.part) - Math.abs(a.part))
    .slice(0, TOP);

/** A count's change, bot by bot: each bot's part is its own change. */
function countMove(metric: string, now: AgentRow[], before: AgentRow[], get: Get): Move | null {
  const rows = byAgent(now, before).map((r) => {
    const b = r.before ? get(r.before) : 0;
    const n = r.now ? get(r.now) : 0;
    return { agent: r.name, part: n - b, before: { n: b, base: 0 }, now: { n, base: 0 } };
  });
  const b = rows.reduce((s, r) => s + r.before.n, 0);
  const n = rows.reduce((s, r) => s + r.now.n, 0);
  if (b === 0 && n === 0) return null;
  return { metric, kind: "count", before: b, now: n, change: n - b, drivers: top(rows) };
}

/**
 * A rate's change, bot by bot: its own rate change, weighted by its share of calls now, plus its
 * change in share times how far its old rate sat from the old average (a growing bot with a low
 * rate pulls the total down even when its own rate holds). The parts add up exactly to the change.
 * A bot new in this period counts against the old average. In percentage points.
 */
function rateMove(
  metric: string,
  of: string,
  now: AgentRow[],
  before: AgentRow[],
  num: Get,
  base: Get,
): Move | null {
  const sum = (rows: AgentRow[], f: Get) => rows.reduce((s, a) => s + f(a), 0);
  const B = sum(before, base);
  const N = sum(now, base);
  if (B === 0 || N === 0) return null;
  const R0 = sum(before, num) / B;
  const R1 = sum(now, num) / N;
  const rows = byAgent(now, before).map((r) => {
    const b = { n: r.before ? num(r.before) : 0, base: r.before ? base(r.before) : 0 };
    const n = { n: r.now ? num(r.now) : 0, base: r.now ? base(r.now) : 0 };
    const r0 = b.base ? b.n / b.base : R0;
    const r1 = n.base ? n.n / n.base : r0;
    const part = (n.base / N) * (r1 - r0) + (n.base / N - b.base / B) * (r0 - R0);
    return { agent: r.name, part: part * 100, before: b, now: n };
  });
  return {
    metric,
    kind: "rate",
    of,
    before: R0 * 100,
    now: R1 * 100,
    change: (R1 - R0) * 100,
    drivers: top(rows),
  };
}

/** What moved the headline numbers against the previous period, and which bots moved them. */
export function moves(now: AgentRow[], before: AgentRow[]): Move[] {
  const reports = (a: AgentRow) => a.appliedReported > 0;
  return [
    countMove("Calls", now, before, (a) => a.calls),
    rateMove(
      "Connect rate",
      "outbound calls",
      now,
      before,
      (a) => a.outConnected,
      (a) => a.outbound,
    ),
    countMove("Applied", now.filter(reports), before.filter(reports), (a) => a.applied),
    rateMove(
      "Location captured",
      "answered calls asked",
      now,
      before,
      (a) => a.loc.any,
      (a) => a.loc.asked,
    ),
  ].filter((m): m is Move => m !== null);
}

