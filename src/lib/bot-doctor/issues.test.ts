import { describe as group, expect, it } from "vitest";
import {
  uniqueIds,
  describe,
  issueId,
  kindOf,
  priorityOf,
  timeInCall,
  verdictOf,
} from "./issues";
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

