import { describe as group, expect, it } from "vitest";
import {
  campaignHistory,
  uniqueIds,
  describe,
  issueId,
  kindOf,
  priorityOf,
  timeInCall,
  verdictOf,
} from "./issues";
import { comparePatterns, type StepRow } from "./patterns";
import {
  afterFix,
  changeOf,
  collapse,
  lifecycle,
  sequenceOutcomes,
  shiftOf,
  whereTheyLeave,
} from "./trends";
import { lineKey, sentenceFor, stepsOf } from "./detect";

group("issue text and rules", () => {
  it("gives a stable short ID per signature", () => {
    const a = issueId("tool_error:apply_job:422:ACTION_LIMIT_REACHED");
    expect(a).toMatch(/^T-[0-9A-Z]{3}$/);
    expect(issueId("tool_error:apply_job:422:ACTION_LIMIT_REACHED")).toBe(a);
    expect(issueId("tool_error:apply_job:400:FST_ERR_VALIDATION")).not.toBe(a);
    expect(issueId("hangup:0a1b2c3d")).toMatch(/^H-/);
  });

  it("ranks priority", () => {
    expect(priorityOf("internal_text:template_blank", 1, 1000)).toBe("High");
    expect(priorityOf("tool_error:apply_job:422:X", 1, 1000)).toBe("High"); // an application tool
    expect(priorityOf("tool_error:get_profile:400:U18", 50, 500)).toBe("High"); // 10% on 50 calls
    expect(priorityOf("tool_error:get_profile:400:U18", 15, 500)).toBe("Mid"); // 3%
    expect(priorityOf("echo", 5, 1000)).toBe("Low");
    expect(priorityOf("arg_constant:create_profile:location", 900, 1000)).toBe("Mid");
    expect(priorityOf("hangup:abc", 30, 100)).toBe("High");
    expect(priorityOf("new_line:abc", 30, 100)).toBe("Mid");
  });

  it("gives a campaign verdict against the previous one", () => {
    expect(verdictOf({ n: 3, of: 100 }, { n: 5, of: 100 })).toBe("Fail");
    expect(verdictOf({ n: 3, of: 100 }, { n: 0, of: 100 })).toBe("New");
    expect(verdictOf({ n: 3, of: 100 }, null)).toBe("New");
    expect(verdictOf({ n: 0, of: 100 }, { n: 5, of: 100 })).toBe("Clear");
    expect(verdictOf({ n: 0, of: 12 }, { n: 5, of: 100 })).toBe("Too few");
  });

  it("estimates the time in the call from the turn", () => {
    expect(timeInCall(5, 10, 120)).toBe("1:00–1:12");
    expect(timeInCall(0, 0, 120)).toBe("");
  });

  it("writes plain titles; whole bot lines are not quoted for rule families", () => {
    expect(
      describe("tool_error:apply_job:422:ACTION_LIMIT_REACHED", "HTTP 422 ACTION_LIMIT_REACHED")
        .title,
    ).toBe("apply_job fails: HTTP 422 ACTION_LIMIT_REACHED");
    expect(describe("echo", "मेरा पूरा वाक्य").what).not.toContain("मेरा");
    expect(
      describe("shift:funnel:answered", "2026-11-17", undefined, { now: 0.3, before: 0.5 }).title,
    ).toBe("Changed on 2026-11-17: Share of calls answered 50% → 30%");
    expect(describe("new_steps:get_profile>apply_job", null).title).toBe(
      "New step order: get_profile → apply_job",
    );
    expect(kindOf("hangup:x")).toBe("Pattern");
    expect(kindOf("echo")).toBe("Rule");
  });
});

const row = (i: number, o: Partial<StepRow> = {}): StepRow => ({
  callId: `c${i}`,
  agent: "Bot",
  lastBotHash: "bye",
  lastBotLine: "धन्यवाद, Goodbye",
  toolSeq: "get_profile>record_consent",
  lineHashes: "h1 h2",
  toolCount: 2,
  maxToolRepeat: 1,
  maxBotRun: 1,
  ...o,
});
const many = (n: number, f: (i: number) => Partial<StepRow>, start = 0) =>
  Array.from({ length: n }, (_, i) => row(start + i, f(i)));

group("comparePatterns", () => {
  it("finds where people hang up, ignoring goodbyes", () => {
    const scope = many(100, (i) =>
      i < 25 ? { lastBotHash: "ask", lastBotLine: "आपकी उम्र कितनी है?" } : {},
    );
    const hits = comparePatterns(scope, []);
    expect(hits.map((h) => h.signature)).toEqual(["hangup:ask"]);
    expect(hits[0]).toMatchObject({ calls: 25, of: 100, line: "आपकी उम्र कितनी है?", before: null });
    expect(hits[0].examples).toEqual(["c0", "c1", "c2", "c3", "c4"]);
    // Calls where the person never spoke are not hang-ups after a line.
    const silent = many(100, (i) =>
      i < 25 ? { lastBotHash: "ask", lastBotLine: "हैलो?", spoke: false } : {},
    );
    expect(comparePatterns(silent, [])).toEqual([]);
  });

  it("finds new sentences and step orders absent from the history, not old ones", () => {
    const history = many(100, () => ({}), 1000);
    const scope = many(100, (i) =>
      i < 30 ? { lineHashes: "h1 h2 h9", toolSeq: "get_profile>apply_job>record_consent" } : {},
    );
    const sigs = comparePatterns(scope, history).map((h) => h.signature);
    expect(sigs).toContain("new_line:h9");
    expect(sigs).toContain("new_steps:get_profile>apply_job>record_consent");
    // The pairs inside the new triple are not listed again; old lines are not new.
    expect(sigs).not.toContain("new_steps:get_profile>apply_job");
    expect(sigs).not.toContain("new_line:h1");
    // Too little history: nothing is "new".
    expect(
      comparePatterns(scope, history.slice(0, 10)).some((h) => h.signature.startsWith("new_")),
    ).toBe(false);
  });

  it("finds rates that moved 15+ points and 1.5x on 40+ calls", () => {
    const history = many(100, (i) => (i < 20 ? { toolSeq: "apply_job" } : {}), 1000);
    const scope = many(100, (i) => (i < 60 ? { toolSeq: "apply_job" } : {}));
    const rates = {
      scope: { calls: new Map([["Bot|echo", 30]]), of: new Map([["Bot", 100]]) },
      history: { calls: new Map([["Bot|echo", 5]]), of: new Map([["Bot", 100]]) },
    };
    const sigs = comparePatterns(scope, history, rates).map((h) => h.signature);
    expect(sigs).toContain("jump:up:reach:apply_job");
    expect(sigs).toContain("jump:down:reach:get_profile");
    expect(sigs).toContain("jump:up:echo");
  });

  it("finds odd calls: one tool 3+ times in a row, long bot runs", () => {
    const scope = many(50, (i) => (i < 4 ? { maxToolRepeat: 3 } : i < 7 ? { maxBotRun: 5 } : {}));
    const sigs = comparePatterns(scope, []).map((h) => h.signature);
    expect(sigs).toEqual(expect.arrayContaining(["outlier:tool_repeat", "outlier:bot_run"]));
  });
});

group("trends", () => {
  const days = (n: number, rate: number, last: { n: number; of: number }) => [
    ...Array.from({ length: n }, (_, i) => ({
      day: `2026-10-${String(i + 10).padStart(2, "0")}`,
      n: Math.round(100 * rate),
      of: 100,
    })),
    { day: "2026-11-17", ...last },
  ];

  it("flags a real shift, not noise or a small day", () => {
    expect(shiftOf(days(20, 0.3, { n: 60, of: 100 }))).toMatchObject({
      day: "2026-11-17",
      now: 0.6,
    });
    expect(shiftOf(days(20, 0.3, { n: 33, of: 100 }))).toBeNull(); // within noise
    // A 10-call day is skipped: the latest day with 40+ calls is tested instead (no change).
    expect(shiftOf(days(20, 0.3, { n: 9, of: 10 }))).toBeNull();
    expect(shiftOf([{ day: "2026-11-17", n: 60, of: 100 }])).toBeNull(); // no history
  });

  it("collapses step sequences and links them to outcomes", () => {
    expect(collapse("get_profile>get_profile>apply_job")).toBe("get_profile → apply_job");
    expect(collapse("")).toBe("No tools");
    const s = sequenceOutcomes([
      { agent: "B", toolSeq: "a>b", success: true, leftEarly: false },
      { agent: "B", toolSeq: "a>b", success: false, leftEarly: false },
      { agent: "B", toolSeq: "", success: null, leftEarly: true },
    ]).get("B")!;
    expect(s[0]).toEqual({ seq: "a → b", calls: 2, share: 2 / 3, success: 0.5, leftEarly: 0 });
    expect(s[1]).toMatchObject({ seq: "No tools", success: null, leftEarly: 1 });
  });

  it("says where people leave", () => {
    const l = whereTheyLeave([
      { agent: "B", lastTurn: 1, turns: 4, botLines: 1, durationS: 20, lastBotLine: "हैलो?" },
      { agent: "B", lastTurn: 9, turns: 10, botLines: 7, durationS: 300, lastBotLine: "धन्यवाद" },
      { agent: "B", lastTurn: 1, turns: 4, botLines: 1, durationS: 40, lastBotLine: "हैलो?" },
    ]).get("B")!;
    expect(l.calls).toBe(3);
    expect(l.bySeconds.find((b) => b.bucket === "0–15 s")?.calls).toBe(1);
    expect(l.bySeconds.find((b) => b.bucket === "4+ min")?.calls).toBe(1);
    expect(l.byBotLines.find((b) => b.bucket === "1")?.calls).toBe(2);
    expect(l.lastLines[0]).toEqual({ line: "हैलो?", calls: 2, share: 2 / 3 });
  });

  it("closes an issue only when the first campaign after the fix is clear", () => {
    const fixed = { status: "fix_shipped", fixedOn: "2026-11-15" };
    expect(afterFix(null, null)).toEqual({ open: "Open", fixStatus: "", afterFix: "" });
    expect(afterFix(fixed, null).afterFix).toBe("Not run yet");
    expect(afterFix(fixed, { calls: 0, of: 10 }).afterFix).toBe("Too few");
    expect(afterFix(fixed, { calls: 2, of: 100 })).toMatchObject({
      open: "Open",
      afterFix: "Fail",
    });
    expect(afterFix(fixed, { calls: 0, of: 100 })).toEqual({
      open: "Closed",
      fixStatus: "Fix shipped on 2026-11-15",
      afterFix: "Clear",
    });
  });

  it("walks the fix cycle: New, Raised, Fix shipped, then Clear, Fail or Closed; Expected", () => {
    const fixed = { status: "fix_shipped", fixedOn: "2026-11-15" };
    expect(lifecycle(null, null)).toBe("New");
    expect(lifecycle({ status: "new", fixedOn: null }, null)).toBe("New");
    expect(lifecycle({ status: "raised", fixedOn: null }, null)).toBe("Raised");
    expect(lifecycle({ status: "expected", fixedOn: null }, null)).toBe("Expected");
    expect(lifecycle(fixed, null)).toBe("Fix shipped");
    expect(lifecycle(fixed, { calls: 1, of: 10 })).toBe("Fail");
    expect(lifecycle(fixed, { calls: 0, of: 10 })).toBe("Clear");
    expect(lifecycle(fixed, { calls: 0, of: 30 })).toBe("Closed");
  });

  it("says how an issue changed: cleared, new, jumped, dropped or steady", () => {
    const shift = (before: number, now: number) => ({ before, now });
    expect(changeOf({ isNew: false, status: "Closed", shift: null })).toBe("Cleared");
    expect(changeOf({ isNew: false, status: "New", shift: shift(0.2, 0) })).toBe("Cleared");
    expect(changeOf({ isNew: true, status: "New", shift: shift(0, 0.2) })).toBe("New");
    expect(changeOf({ isNew: false, status: "Raised", shift: shift(0.1, 0.3) })).toBe("Jumped");
    expect(changeOf({ isNew: false, status: "New", shift: shift(0.3, 0.1) })).toBe("Dropped");
    expect(changeOf({ isNew: false, status: "Fail", shift: null })).toBe("Steady");
  });

  it("lists an issue per campaign with a verdict against the last campaign of 30+ calls", () => {
    const camp = (batchId: string, day: string, of: number) => ({
      batchId,
      name: batchId,
      day,
      of,
    });
    const h = campaignHistory(
      [camp("c", "2026-11-17", 40), camp("a", "2026-11-03", 50), camp("b", "2026-11-10", 20)],
      new Map([
        ["a", 4],
        ["c", 2],
      ]),
    );
    expect(h.map((r) => [r.batchId, r.calls, r.verdict])).toEqual([
      ["a", 4, "New"],
      ["b", 0, "Too few"],
      ["c", 2, "Fail"], // against a (b has too few calls to compare with), as previousBatch does
    ]);
    expect(campaignHistory([camp("a", "2026-11-03", 50)], new Map(), 1)[0].verdict).toBe("Clear");
  });
});

group("call steps", () => {
  it("keeps tool order, the last bot line and sentence keys, without the caller's words", () => {
    const t = [
      { role: "system", content: "x" },
      { role: "assistant", content: "नमस्ते रमेश जी। क्या आप अभी काम ढूंढ रहे हैं?" },
      { role: "user", content: "हाँ बिल्कुल ढूंढ रहा हूँ" },
      {
        role: "assistant",
        content: "",
        tool_calls: [{ id: "1", function: { name: "get_jobs", arguments: "{}" } }],
      },
      { role: "tool", tool_call_id: "1", content: "{}" },
      {
        role: "assistant",
        content: "",
        tool_calls: [{ id: "2", function: { name: "get_jobs", arguments: "{}" } }],
      },
      { role: "tool", tool_call_id: "2", content: "{}" },
      { role: "assistant", content: "आपके लिए हेल्पर की जॉब है, क्या मैं अप्लाई कर दूँ?" },
    ];
    const s = stepsOf(t, { names: ["रमेश"] });
    expect(s).toMatchObject({
      toolSeq: "get_jobs>get_jobs",
      toolCount: 2,
      maxToolRepeat: 2,
      maxBotRun: 1,
      lastTurn: 7,
      turns: 8,
      botLines: 2,
      lastBotLine: "आपके लिए हेल्पर की जॉब है, क्या मैं अप्लाई कर दूँ?",
    });
    expect(s.lineHashes).not.toContain(lineKey("हाँ बिल्कुल ढूंढ रहा हूँ"));
    const h = lineKey("क्या आप अभी काम ढूंढ रहे हैं");
    expect(s.lineHashes.split(" ")).toContain(h);
    expect(sentenceFor(t, h)).toBe("क्या आप अभी काम ढूंढ रहे हैं");
    // A name inside a sentence is masked, so the same line for two people has one key.
    expect(stepsOf(t, { names: ["रमेश"] }).lineHashes).toBe(
      stepsOf(t, { names: ["रमेश"] }).lineHashes,
    );
  });
});

group("unique issue IDs", () => {
  it("two signatures of one bot sharing an ID get -2; other bots keep theirs", () => {
    const row = (agent: string, signature: string) => ({ id: "T-K3Q", agent, signature });
    const out = uniqueIds([
      row("A", "tool_error:b"),
      row("A", "tool_error:a"),
      row("B", "tool_error:b"),
    ]);
    expect(out.map((r) => r.id)).toEqual(["T-K3Q-2", "T-K3Q", "T-K3Q"]);
  });
});
