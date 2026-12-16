import { describe, expect, it } from "vitest";
import { summarise, toMessages, transcriptOf } from "./campaign";

const line = "Namaste main Blue Dots se bol rahi hoon aapke liye naukri hai";
const echoText = `Bot: ${line}\nUser: ${line}\nBot: Theek hai dhanyavaad`;

describe("Bot Doctor on campaign data", () => {
  it("reads the transcript from data or data.raw, text or JSON", () => {
    expect(transcriptOf({ call_transcript: "Bot: hi" })).toBe("Bot: hi");
    expect(transcriptOf({ raw: { transcript: "User: hi" } })).toBe("User: hi");
    expect(transcriptOf({})).toBeNull();
    expect(toMessages("Bot: hi\nmore\nUser: yes")).toEqual([{ role: "assistant", content: "hi more" }, { role: "user", content: "yes" }]);
    expect(toMessages('[{"speaker":"bot","text":"hi"}]')?.[0]).toMatchObject({ role: "assistant", content: "hi" });
    expect(toMessages("no speakers here")).toBeNull();
  });

  it("groups findings into issues with counts, examples, bots and days", () => {
    const row = (id: string, transcript: string | null) => ({ call_id: id, program: "kkb", campaign_date: "2026-12-10", city_campaign: "Ghaziabad", language: "Hindi", data: transcript ? { call_transcript: transcript } : {} });
    const s = summarise([row("a", echoText), row("b", echoText), row("c", "Bot: hello\nUser: haan"), row("d", null)]);
    expect(s).toMatchObject({ fetched: 4, read: 3, withIssue: 2 });
    const echo = s.issues.find((i) => i.signature === "echo")!;
    expect(echo).toMatchObject({ calls: 2, of: 3, bots: [{ bot: "KKB · Ghaziabad · Hindi", calls: 2 }], days: [{ day: "2026-12-10", calls: 2 }] });
    expect(echo.examples.map((e) => e.callId)).toEqual(["a", "b"]);
    expect(s.bots).toEqual([{ bot: "KKB · Ghaziabad · Hindi", read: 3, withIssue: 2 }]);
  });
});

