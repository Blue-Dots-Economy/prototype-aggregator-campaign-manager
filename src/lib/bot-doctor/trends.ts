// Explainable statistics over a bot's calls: real rate changes (a day against the 30 days before
// it), the step sequences that lead to success or to people leaving, and where people leave.
// Bot lines and tool names only. Pure: issues.server.ts loads the rows.

export type DayCount = { day: string; n: number; of: number };
export type Shift = { day: string; before: number; now: number; n: number; of: number; z: number };

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

/**
 * The latest day with `minN`+ calls, tested against the 30 days before it with a two-sample
 * proportion z-test (pooled). A shift needs |z| >= 3, `points`+ change and `minN`+ calls on both
 * sides, so a quiet day or a small campaign is not called a change.
 */
export function shiftOf(
  series: DayCount[],
  { minN = 40, z = 3, points = 0.05 } = {},
): Shift | null {
  const days = [...series].sort((a, b) => a.day.localeCompare(b.day));
  const last = [...days].reverse().find((d) => d.of >= minN);
  if (!last) return null;
  const from = dayMs(last.day) - 30 * 86_400_000;
  let n0 = 0;
  let of0 = 0;
  for (const d of days)
    if (dayMs(d.day) >= from && d.day < last.day) {
      n0 += d.n;
      of0 += d.of;
    }
  if (of0 < minN) return null;
  const p1 = last.n / last.of;
  const p0 = n0 / of0;
  const p = (last.n + n0) / (last.of + of0);
  const se = Math.sqrt(p * (1 - p) * (1 / last.of + 1 / of0));
  const score = se ? (p1 - p0) / se : 0;
  if (Math.abs(score) < z || Math.abs(p1 - p0) < points) return null;
  return { day: last.day, before: p0, now: p1, n: last.n, of: last.of, z: score };
}

function byAgent<R extends { agent: string }>(rows: R[]) {
  const m = new Map<string, R[]>();
  for (const r of rows) m.set(r.agent, [...(m.get(r.agent) ?? []), r]);
  return m;
}

export type OutcomeRow = {
  agent: string;
  toolSeq: string | null;
  /** The bot's own result: applied, else engaged (null when it reports neither). */
  success: boolean | null;
  /** Left early: said nothing, left in the opening, or talked under a minute. */
  leftEarly: boolean;
};
export type SequenceStat = {
  seq: string;
  calls: number;
  share: number;
  success: number | null;
  leftEarly: number;
};

/** Tool names in order with repeats collapsed ("get_profile → apply_job"), or "No tools". */
export const collapse = (seq: string | null) =>
  (seq ?? "")
    .split(">")
    .filter((t, i, a) => t && t !== a[i - 1])
    .join(" → ") || "No tools";

/** Per bot, the most common step sequences with the share that succeed and that leave early. */
export function sequenceOutcomes(rows: OutcomeRow[], top = 8): Map<string, SequenceStat[]> {
  const out = new Map<string, SequenceStat[]>();
  for (const [agent, list] of byAgent(rows)) {
    const m = new Map<string, { n: number; ok: number; known: number; early: number }>();
    for (const r of list) {
      const k = collapse(r.toolSeq);
      const x = m.get(k) ?? { n: 0, ok: 0, known: 0, early: 0 };
      x.n++;
      if (r.success !== null) {
        x.known++;
        if (r.success) x.ok++;
      }
      if (r.leftEarly) x.early++;
      m.set(k, x);
    }
    out.set(
      agent,
      [...m]
        .sort((a, b) => b[1].n - a[1].n)
        .slice(0, top)
        .map(([seq, x]) => ({
          seq,
          calls: x.n,
          share: x.n / list.length,
          success: x.known ? x.ok / x.known : null,
          leftEarly: x.early / x.n,
        })),
    );
  }
  return out;
}

export type LeaveRow = {
  agent: string;
  lastTurn: number;
  turns: number;
  botLines: number;
  durationS: number;
  lastBotLine: string | null;
};
export type Bucket = { bucket: string; calls: number };
export type LeaveStats = {
  calls: number;
  bySeconds: Bucket[];
  byBotLines: Bucket[];
  lastLines: { line: string; calls: number; share: number }[];
};

const SECONDS: [string, number][] = [
  ["0–15 s", 15],
  ["15–30 s", 30],
  ["30–60 s", 60],
  ["1–2 min", 120],
  ["2–4 min", 240],
  ["4+ min", Infinity],
];
const LINES: [string, number][] = [
  ["1", 1],
  ["2", 2],
  ["3", 3],
  ["4–5", 5],
  ["6–10", 10],
  ["11+", Infinity],
];

/** Per bot: when people leave (approx seconds, bot lines said) and the lines they leave after. */
export function whereTheyLeave(rows: LeaveRow[]): Map<string, LeaveStats> {
  const out = new Map<string, LeaveStats>();
  const at = (b: [string, number][], v: number) => b.findIndex(([, max]) => v <= max);
  for (const [agent, list] of byAgent(rows)) {
    const secs = SECONDS.map(([bucket]) => ({ bucket, calls: 0 }));
    const lines = LINES.map(([bucket]) => ({ bucket, calls: 0 }));
    const last = new Map<string, number>();
    for (const r of list) {
      // The person leaves after the bot's last line: the end of that turn's slice of the call.
      const s = r.turns ? ((r.lastTurn + 1) / r.turns) * r.durationS : r.durationS;
      secs[at(SECONDS, s)].calls++;
      lines[at(LINES, Math.max(1, r.botLines))].calls++;
      if (r.lastBotLine) last.set(r.lastBotLine, (last.get(r.lastBotLine) ?? 0) + 1);
    }
    out.set(agent, {
      calls: list.length,
      bySeconds: secs,
      byBotLines: lines,
      lastLines: [...last]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([line, calls]) => ({ line, calls, share: calls / list.length })),
    });
  }
  return out;
}

export type StatusRow = { status: string; fixedOn: string | null };
export type AfterFix = {
  /** Owner's columns: Open/Closed, Fix status, Campaign after fix. */
  open: "Open" | "Closed";
  fixStatus: string;
  afterFix: "Clear" | "Fail" | "Too few" | "Not run yet" | "";
};

/**
 * After "fix shipped on <day>": the first campaign of the bot from that day decides. Closed only
 * when that campaign is Clear on enough calls (`minCalls`).
 */
export function afterFix(
  status: StatusRow | null,
  first: { calls: number; of: number } | null,
  minCalls = 30,
): AfterFix {
  if (!status || status.status !== "fix_shipped" || !status.fixedOn)
    return { open: "Open", fixStatus: "", afterFix: "" };
  const fixStatus = `Fix shipped on ${status.fixedOn}`;
  if (!first) return { open: "Open", fixStatus, afterFix: "Not run yet" };
  // Seen again is a fail on any number of calls; gone needs enough calls to mean anything.
  if (first.calls > 0) return { open: "Open", fixStatus, afterFix: "Fail" };
  if (first.of < minCalls) return { open: "Open", fixStatus, afterFix: "Too few" };
  return { open: "Closed", fixStatus, afterFix: "Clear" };
}

/** What an admin can set; Clear, Fail and Closed follow from the first campaign after a fix. */
export const SET_STATUSES = ["new", "raised", "fix_shipped", "expected"] as const;
export type SetStatus = (typeof SET_STATUSES)[number];
export type IssueStatus =
  "New" | "Raised" | "Fix shipped" | "Clear" | "Fail" | "Closed" | "Expected";

/**
 * An issue's place in the fix cycle: New -> Raised -> Fix shipped -> Clear or Fail after the first
 * campaign of the bot from the fix day -> Closed when that campaign is clear on `minCalls`+ calls.
 * Expected = won't fix. `first` is null until that campaign ran (and always for patterns).
 */
export function lifecycle(
  stored: StatusRow | null,
  first: { calls: number; of: number } | null,
  minCalls = 30,
): IssueStatus {
  if (stored?.status === "raised") return "Raised";
  if (stored?.status === "expected") return "Expected";
  if (stored?.status !== "fix_shipped") return "New";
  if (!stored.fixedOn || !first) return "Fix shipped";
  if (first.calls > 0) return "Fail";
  return first.of >= minCalls ? "Closed" : "Clear";
}

export type Change = "New" | "Jumped" | "Dropped" | "Cleared" | "Steady";

/** The Change column: cleared after a fix, new in the period, a real rate change, else steady. */
export function changeOf(i: {
  isNew: boolean;
  status: IssueStatus;
  shift: { before: number; now: number } | null;
}): Change {
  if (i.status === "Closed" || i.status === "Clear" || (i.shift && i.shift.now === 0))
    return "Cleared";
  if (i.isNew) return "New";
  if (i.shift) return i.shift.now > i.shift.before ? "Jumped" : "Dropped";
  return "Steady";
}
