// The comparison layer: patterns nobody described, found by comparing a bot's calls in scope (a
// period or a campaign) with its own history (the 30 days before, or its previous campaign).
// Meaning-free and on bot lines and tool steps only (app.call_steps), never the caller's words.
// Pure: issues.server.ts loads the rows and turns the hits into issues.

export type StepRow = {
  callId: string;
  agent: string;
  lastBotHash: string | null;
  lastBotLine: string | null;
  toolSeq: string | null;
  lineHashes: string | null;
  toolCount: number;
  maxToolRepeat: number;
  maxBotRun: number;
  /** False when the person never said anything (silence, voicemail): not a hang-up after a line. */
  spoke?: boolean;
};

export type PatternHit = {
  signature: string;
  agent: string;
  calls: number;
  of: number;
  /** Share in the history (null when there is none to compare with). */
  before: number | null;
  /** Newest first (rows arrive newest first). */
  examples: string[];
  /** Bot text the title quotes: the last line, or (filled by the server) the new sentence. */
  line: string | null;
};

/** Rule-issue counts per bot and signature, for rate jumps. */
export type Rates = { calls: Map<string, number>; of: Map<string, number> };

export const T = {
  hangupMin: 20,
  hangupShare: 0.1,
  newMin: 20,
  newShare: 0.05,
  /** "Absent before": under 0.5% of 30+ calls in the history. */
  historyMin: 30,
  historyShare: 0.005,
  jumpMin: 40,
  jumpPoints: 0.15,
  jumpRatio: 1.5,
  outlierMin: 3,
  toolRepeat: 3,
  botRun: 4,
};

/** A goodbye is the normal last line: the person leaving after it says nothing. */
const CLOSING = /goodbye|bye|धन्यवाद|शुक्रिया|अलविदा|गुड ?बाय|ಧನ್ಯವಾದ|ಬಾಯ್|thank you|have a (good|nice)/i;

const byAgent = (rows: StepRow[]) => {
  const m = new Map<string, StepRow[]>();
  for (const r of rows) m.set(r.agent, [...(m.get(r.agent) ?? []), r]);
  return m;
};

/** Distinct values per call, counted over calls, with the newest examples. */
function tally(rows: StepRow[], valuesOf: (r: StepRow) => Iterable<string>) {
  const m = new Map<string, { n: number; ex: string[] }>();
  for (const r of rows)
    for (const v of new Set(valuesOf(r))) {
      if (!v) continue;
      const x = m.get(v) ?? { n: 0, ex: [] };
      x.n++;
      if (x.ex.length < 5) x.ex.push(r.callId);
      m.set(v, x);
    }
  return m;
}

const tools = (r: StepRow) => (r.toolSeq ? r.toolSeq.split(">") : []);
/** Consecutive tool pairs and triples, e.g. "get_profile>apply_job". */
function stepGrams(r: StepRow): string[] {
  const t = tools(r);
  const out: string[] = [];
  for (let i = 0; i + 1 < t.length; i++) {
    if (t[i] !== t[i + 1]) out.push(`${t[i]}>${t[i + 1]}`);
    if (i + 2 < t.length && new Set(t.slice(i, i + 3)).size === 3)
      out.push(t.slice(i, i + 3).join(">"));
  }
  return out;
}

const jumped = (now: number, nowOf: number, was: number, wasOf: number) => {
  if (nowOf < T.jumpMin || wasOf < T.jumpMin) return null;
  const a = now / nowOf;
  const b = was / wasOf;
  if (a - b >= T.jumpPoints && a >= b * T.jumpRatio) return "up";
  if (b - a >= T.jumpPoints && b >= a * T.jumpRatio) return "down";
  return null;
};

function p99(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.99))] ?? 0;
}

/** Every pattern hit for each bot in scope, against that bot's history. */
export function comparePatterns(
  scope: StepRow[],
  history: StepRow[],
  rates?: { scope: Rates; history: Rates },
): PatternHit[] {
  const hits: PatternHit[] = [];
  const past = byAgent(history);
  for (const [agent, rows] of byAgent(scope)) {
    const before = past.get(agent) ?? [];
    const of = rows.length;
    const hof = before.length;
    const hit = (
      signature: string,
      calls: number,
      ex: string[],
      was: number | null,
      line: string | null = null,
    ) => hits.push({ signature, agent, calls, of, before: was, examples: ex, line });

    // 1. Where people hang up: the bot's last line (first 8 words), not a goodbye.
    const lastLine = new Map(rows.map((r) => [r.lastBotHash ?? "", r.lastBotLine ?? ""]));
    const last = (r: StepRow) => [r.spoke === false ? "" : (r.lastBotHash ?? "")];
    const lasts = tally(rows, last);
    const hLasts = tally(before, last);
    for (const [h, x] of lasts) {
      const line = lastLine.get(h) ?? "";
      const was = hLasts.get(h)?.n ?? 0;
      const high = x.n >= T.hangupMin && x.n / of >= T.hangupShare && !CLOSING.test(line);
      if (high || jumped(x.n, of, was, hof) === "up")
        hit(`hangup:${h}`, x.n, x.ex, hof ? was / hof : null, line);
    }

    // 2. New frequent sentences and step orders (absent from the history).
    if (hof >= T.historyMin) {
      const fresh = (n: number, was: number) =>
        n >= T.newMin && n / of >= T.newShare && was / hof < T.historyShare;
      const hLines = tally(before, (r) => (r.lineHashes ?? "").split(" "));
      for (const [h, x] of tally(rows, (r) => (r.lineHashes ?? "").split(" ")))
        if (fresh(x.n, hLines.get(h)?.n ?? 0))
          hit(`new_line:${h}`, x.n, x.ex, (hLines.get(h)?.n ?? 0) / hof);
      const hSteps = tally(before, stepGrams);
      const steps = [...tally(rows, stepGrams)].filter(([g, x]) =>
        fresh(x.n, hSteps.get(g)?.n ?? 0),
      );
      // A new triple already says what its pairs say.
      const triples = steps.filter(([g]) => g.split(">").length === 3).map(([g]) => g);
      for (const [g, x] of steps)
        if (g.split(">").length === 3 || !triples.some((t) => `>${t}>`.includes(`>${g}>`)))
          hit(`new_steps:${g}`, x.n, x.ex, (hSteps.get(g)?.n ?? 0) / hof);
    }

    // 3. Rates that moved: how many calls reach each tool, and each rule issue.
    const reach = tally(rows, tools);
    const hReach = tally(before, tools);
    for (const t of new Set([...reach.keys(), ...hReach.keys()])) {
      const n = reach.get(t)?.n ?? 0;
      const was = hReach.get(t)?.n ?? 0;
      const dir = jumped(n, of, was, hof);
      if (dir) hit(`jump:${dir}:reach:${t}`, n, reach.get(t)?.ex ?? [], was / hof);
    }
    if (rates) {
      const sOf = rates.scope.of.get(agent) ?? 0;
      const hOf = rates.history.of.get(agent) ?? 0;
      const sigs = new Set<string>();
      for (const k of [...rates.scope.calls.keys(), ...rates.history.calls.keys()])
        if (k.startsWith(`${agent}|`)) sigs.add(k.slice(agent.length + 1));
      for (const s of sigs) {
        const n = rates.scope.calls.get(`${agent}|${s}`) ?? 0;
        const was = rates.history.calls.get(`${agent}|${s}`) ?? 0;
        const dir = jumped(n, sOf, was, hOf);
        if (dir)
          hits.push({
            signature: `jump:${dir}:${s}`,
            agent,
            calls: n,
            of: sOf,
            before: was / hOf,
            examples: [],
            line: null,
          });
      }
    }

    // 4. Outlier calls: many tool calls (above the bot's 99th percentile), one tool 3+ times in a
    // row, or 4+ bot lines in a row with no reply.
    const limit = p99([...rows, ...before].map((r) => r.toolCount));
    const outliers: [string, (r: StepRow) => boolean][] = [
      ["tool_count", (r) => limit >= 3 && of + hof >= 100 && r.toolCount > limit],
      ["tool_repeat", (r) => r.maxToolRepeat >= T.toolRepeat],
      ["bot_run", (r) => r.maxBotRun >= T.botRun],
    ];
    for (const [kind, test] of outliers) {
      const list = rows.filter(test);
      const was = before.filter(test).length;
      if (list.length >= T.outlierMin)
        hit(
          `outlier:${kind}`,
          list.length,
          list.slice(0, 5).map((r) => r.callId),
          hof ? was / hof : null,
          kind === "tool_count" ? String(limit) : null,
        );
    }
  }
  return hits;
}
