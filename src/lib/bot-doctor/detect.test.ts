import { describe, expect, it } from "vitest";
import { detect, internalText, parseTranscript, stepsOf, type Message } from "./detect";

// Synthetic transcripts: a system prompt, then the turns Raya stores.
let n = 0;
const sys: Message = { role: "system", content: "prompt" };
const bot = (content: string): Message => ({ role: "assistant", content });
const user = (content: string): Message => ({ role: "user", content });
const call = (name: string, args: Record<string, unknown> = {}): Message => ({
  role: "assistant",
  content: "",
  tool_calls: [{ id: `t${++n}`, function: { name, arguments: JSON.stringify(args) } }],
});
const result = (content: string): Message => ({ role: "tool", tool_call_id: `t${n}`, content });

const FAIL_422 =
  "[Error: apply_job request failed (HTTP 422). The outcome is unknown: it may or may not have gone through.] __RAYA_TOOL_DEBUG__ 422 Client Error for url: https://x/api?phone_number=919900000000 {'code': 'ACTION_LIMIT_REACHED'}";
const OK_WRITE = "{'user_id': 'u1', 'items': [{'item_id': 'i1'}]}";
const JOBS =
  "{'message': {'items': [{'item_id': 'j1', 'item_state': {'role': 'Helper'}}], 'meta': {'total': 1}}}";
const NO_JOBS = "{'message': {'items': [], 'meta': {'total': 0}}}";

const sigs = (t: Message[], meta = {}) =>
  detect(t, { language: "Hindi", ...meta }).map((f) => f.signature);

describe("detect", () => {
  it("reads a transcript and ignores junk", () => {
    expect(parseTranscript(null)).toBeNull();
    expect(parseTranscript("not json")).toBeNull();
    expect(parseTranscript('{"a":1}')).toBeNull();
    expect(parseTranscript('[{"role":"user","content":"hello"}]')).toHaveLength(1);
  });

  it("tool errors: HTTP status and code, a web page, an exception", () => {
    const t = [sys, user("हाँ"), call("apply_job"), result(FAIL_422), bot("ठीक है।")];
    const f = detect(t, { language: "Hindi" });
    expect(f.map((x) => x.signature)).toContain("tool_error:apply_job:422:ACTION_LIMIT_REACHED");
    const e = f.find((x) => x.detector === "tool_error")!;
    expect(e.snippet).toBe("HTTP 422 ACTION_LIMIT_REACHED"); // the code only, never the URL
    expect(e.turn).toBe(3);
    expect(e.turns).toBe(5);
    expect(sigs([sys, call("get_jobs"), result("<!DOCTYPE html><html>")])).toContain(
      "tool_error:get_jobs:html",
    );
    expect(
      sigs([
        sys,
        call("get_jobs"),
        result("[Error: get_jobs failed: Exception] Exception: API details not found"),
      ]),
    ).toContain("tool_error:get_jobs:error");
    expect(
      sigs([sys, call("get_jobs"), result(JOBS)]).some((s) => s.startsWith("tool_error")),
    ).toBe(false);
  });

  it("success said after a failed write; not when the bot hedges or a read failed", () => {
    const after = (line: string, tool = "apply_job") => [
      sys,
      bot("क्या मैं अप्लाई कर दूँ?"),
      user("हाँ जी"),
      call(tool),
      result(FAIL_422),
      bot(line),
    ];
    expect(sigs(after("इस जॉब के लिए आपकी दिलचस्पी हमने नोट कर ली है।"))).toContain(
      "success_after_failure:apply_job",
    );
    expect(sigs(after("ಈ ಜಾಬ್‌ಗೆ ನಿಮ್ಮ ಅಪ್ಲಿಕೇಶನ್ ಈಗಾಗಲೇ ಇದೆ."))).toContain(
      "success_after_failure:apply_job",
    );
    expect(sigs(after("शायद अप्लाई हो गया हो, पक्का नहीं कह सकती।"))).not.toContain(
      "success_after_failure:apply_job",
    );
    expect(sigs(after("आपकी प्रोफ़ाइल मिल गई, नोट कर लिया।", "get_profile")).join()).not.toContain(
      "success_after_failure",
    );
  });

  it("none said after a list tool returned results; not after an empty list", () => {
    const t = (r: string) => [
      sys,
      call("get_jobs", { query: "helper" }),
      result(r),
      bot("अभी मुझे कोई जॉब नहीं मिल रही।"),
    ];
    expect(sigs(t(JOBS))).toContain("none_after_results:get_jobs");
    expect(sigs(t(NO_JOBS))).not.toContain("none_after_results:get_jobs");
  });

  it("internal text spoken: template blanks, stage directions, tokens, English instructions", () => {
    expect(sigs([sys, bot("आपके लिए [role] की जॉब है।")])).toContain("internal_text:template_blank");
    expect(sigs([sys, bot("नमस्ते {name} जी")])).toContain("internal_text:template_blank");
    expect(sigs([sys, bot("[No further response]")])).toContain("internal_text:stage_direction");
    expect(sigs([sys, bot("(Waiting for user response)")])).toContain(
      "internal_text:stage_direction",
    );
    expect(sigs([sys, bot("ठीक है <|channel|> हाँ")])).toContain("internal_text:special_token");
    expect(sigs([sys, bot('{ "question": "उम्र?" }')])).toContain("internal_text:json");
    expect(sigs([sys, bot("ठीक है </blockquote>")])).toContain("internal_text:html");
    expect(
      sigs([sys, bot("Wait, the previous turn already asked this and the user said yes. ठीक है।")]),
    ).toContain("internal_text:english_instruction");
  });

  it("does not flag English words a Hindi bot is meant to say", () => {
    // The prototype matched "tool" inside Hindi text; single words and product names are fine.
    expect(sigs([sys, bot("मैं एक AI assistant हूँ, और यह बातचीत रिकॉर्ड की जा सकती है।")])).toEqual([]);
    expect(sigs([sys, bot("यह tool आपकी मदद करेगा, क्या आपके यहाँ कोई नई vacancy है?")])).toEqual([]);
    // Job titles in English are content, not instructions (real data: "Sales Assistant").
    expect(
      sigs([sys, bot("आपके लिए Crew Member, Sales Representative, Fashion Assistant की जॉब्स हैं।")]),
    ).toEqual([]);
    // An English bot's English is not an instruction leak.
    expect(
      detect([sys, bot("I need to check the user response before I proceed")], {
        language: "English",
      }),
    ).toEqual([]);
  });

  it("repeated lines: the opening said again after an answer, and loops", () => {
    const hello = "नमस्ते। शहर प्रशासन की काम की बात पहल में आपका स्वागत है। बताइए, आप अभी काम ढूंढ रहे हैं?";
    expect(sigs([sys, bot(hello), user("आप कौन बोल रहे हैं भाई"), bot(hello)])).toContain(
      "repeated_line:opening",
    );
    const q = "आपके घर के सबसे नज़दीक कौन सा बस स्टॉप या मेट्रो स्टेशन है?";
    const t = [
      sys,
      bot("नमस्ते"),
      bot("जी"),
      bot("ठीक"),
      bot(q),
      user("पता नहीं भाई अभी"),
      bot(q),
      user("बोला ना पता नहीं"),
      bot(q),
    ];
    expect(sigs(t)).toEqual(["repeated_line:loop"]);
  });

  it("repeated lines: not a re-ask after silence, a read-back, or a short confirmation", () => {
    const hello = "हैलो, क्या आप मेरी आवाज़ सुन पा रहे हैं अभी?";
    expect(sigs([sys, bot(hello), user("*No audio/User is speaking softly*"), bot(hello)])).toEqual(
      [],
    );
    const readBack = "तो आपका नाम रमेश कुमार है और आप गाज़ियाबाद में रहते हैं, सही?";
    expect(
      sigs([
        sys,
        bot("a"),
        bot("b"),
        bot("c"),
        user("मेरा नाम रमेश कुमार है गाज़ियाबाद में रहता हूँ"),
        bot(readBack),
        user("हाँ सही"),
        bot(readBack),
      ]),
    ).toEqual([]);
    expect(
      sigs([
        sys,
        bot("a"),
        bot("b"),
        bot("c"),
        bot("ठीक है जी।"),
        user("हाँ ठीक है"),
        bot("ठीक है जी।"),
      ]),
    ).toEqual([]);
  });

  it("echo: the person's line is the bot's last long line; not short replies", () => {
    const line = "मैं माया, कॉलेज की ओर से बात कर रही हूँ, आपके लिए कुछ जॉब्स की जानकारी है।";
    const f = detect([sys, bot(line), user(line)], { language: "Hindi" });
    expect(f.map((x) => x.signature)).toEqual(["echo"]);
    expect(f[0].snippet).toBe(line); // the bot's line, never the person's
    expect(sigs([sys, bot("हैलो, मेरी आवाज़ आ रही है?"), user("हैलो हाँ आवाज़ आ रही है")])).toEqual([]);
  });

  it("writes without a yes: a yes two turns earlier counts, a no does not", () => {
    // Consent asked, yes, then the bot asks the age before the write: not flagged.
    const ok = [
      sys,
      bot("क्या मैं आपकी तरफ़ से शर्तें स्वीकार कर लूँ?"),
      user("हाँ कर दो"),
      bot("आपकी उम्र?"),
      user("बाईस साल"),
      call("record_consent", { age: 22 }),
      result(OK_WRITE),
    ];
    expect(sigs(ok)).toEqual([]);
    const silent = [
      sys,
      bot("क्या मैं अप्लाई कर दूँ?"),
      user("*No audio/User is speaking softly*"),
      call("apply_job"),
    ];
    expect(sigs(silent)).toEqual(["write_without_yes:apply_job"]);
    const refused = [sys, bot("क्या मैं अप्लाई कर दूँ?"), user("नहीं अभी नहीं"), call("apply_job")];
    expect(sigs(refused)).toEqual(["write_without_yes:apply_job:after_no"]);
    // Politeness (जी) and verbs (करो) next to a no are not a yes; a tag "ना" is not a no.
    for (const no of ["नहीं जी", "nahi ji", "मत करो"])
      expect(sigs([sys, bot("अप्लाई करूँ?"), user(no), call("apply_job")]), no).toEqual([
        "write_without_yes:apply_job:after_no",
      ]);
    expect(sigs([sys, bot("अप्लाई करूँ?"), user("ना"), call("apply_job")])).toEqual([
      "write_without_yes:apply_job:after_no",
    ]);
    expect(sigs([sys, bot("अप्लाई करूँ?"), user("हाँ बताइए ना"), call("apply_job")])).toEqual([]);
    // "Do you still need people?" "No" is the request to close the posting.
    expect(sigs([sys, bot("क्या अभी भी लोग चाहिए?"), user("नहीं"), call("close_job")])).toEqual([]);
    // Saving what the person just said (update_profile) needs no separate yes.
    expect(
      sigs([sys, bot("आपका नाम?"), user("रमेश"), call("update_profile", { name: "रमेश" })]),
    ).toEqual([]);
    // A yes before a profile save still covers the apply that follows it.
    const chain = [
      sys,
      bot("अप्लाई करूँ?"),
      user("हाँ"),
      call("create_profile", { role: "Helper" }),
      result(OK_WRITE),
      user("*No audio*"),
      call("apply_job"),
    ];
    expect(sigs(chain).filter((s) => s.startsWith("write"))).toEqual([]);
  });

  it("placeholder arguments: zeros and 'na'; never the hold message", () => {
    const t = [
      sys,
      user("हाँ"),
      call("record_consent", { age: 0, hold_message: "na", terms_check: "ok" }),
      user("हाँ"),
      call("update_job", { role: "na", title: "[role]", salaryMin: 0 }),
    ];
    expect(sigs(t)).toEqual(
      expect.arrayContaining([
        "placeholder_arg:record_consent:age",
        "placeholder_arg:update_job:role",
        "placeholder_arg:update_job:title",
        "placeholder_arg:update_job:salaryMin",
      ]),
    );
    expect(sigs(t).some((s) => s.includes("hold_message"))).toBe(false);
  });

  it("arg values are kept for value keys only (never names or phones)", () => {
    const f = detect([
      sys,
      call("create_profile", { name: "Ramesh", phone: "919900000000", location: "Ghaziabad" }),
    ]);
    expect(
      f.filter((x) => x.detector === "arg_value").map((x) => [x.signature, x.snippet]),
    ).toEqual([["arg_value:create_profile:location", "Ghaziabad"]]);
  });

  it("malformed tool names", () => {
    expect(sigs([sys, call("get_jobs<|channel|>commentary")])).toContain("malformed_tool:get_jobs");
  });

  it("promises a follow-up the bot did not record; not a voicemail goodbye", () => {
    const t = [sys, bot("ठीक है, हम आपको बाद में दोबारा कॉल करेंगे।")];
    expect(sigs(t, { outputs: { callback_requested: false } })).toEqual([
      "unkept_promise:callback",
    ]);
    expect(sigs(t, { outputs: { callback_requested: true } })).toEqual([]);
    const team = [sys, bot("बहुत बढ़िया, हमारी टीम आपसे संपर्क करेगी।")];
    expect(sigs(team, { outputs: { service_provider_interest: "no" } })).toEqual([
      "unkept_promise:team_contact",
    ]);
    expect(sigs(team, { outputs: { service_provider_interest: "yes" } })).toEqual([]);
    expect(
      sigs([sys, bot("It seems like a voicemail, we will call you back soon. Goodbye!")]),
    ).toEqual([]);
  });

  it("masks known names and digit runs in snippets, and caps them at 120 characters", () => {
    const line = "रमेश जी, आपका नंबर 98765 43210 है, [role] की जॉब " + "बहुत ".repeat(40);
    const f = detect([sys, bot(line), user(line)], { language: "Hindi", names: ["Ramesh", "रमेश"] });
    const echo = f.find((x) => x.detector === "echo")!;
    expect(echo.snippet).not.toMatch(/रमेश|98765/);
    expect(echo.snippet.length).toBeLessThanOrEqual(120);
  });

  it("one finding per signature per call", () => {
    const t = [
      sys,
      call("get_profile"),
      result("[Error: get_profile request failed (HTTP 400).] U18_NOT_ALLOWED"),
      call("get_profile"),
      result("[Error: get_profile request failed (HTTP 400).] U18_NOT_ALLOWED"),
    ];
    expect(sigs(t)).toEqual(["tool_error:get_profile:400:U18_NOT_ALLOWED"]);
  });

  it("audit 2026-11-23: no false alarms on correct calls", () => {
    // A failed write that a retry fixed: "done" is true.
    expect(
      sigs([
        sys,
        user("हाँ जी"),
        call("apply_job"),
        result(FAIL_422),
        call("apply_job"),
        result(OK_WRITE),
        bot("हो गया, अप्लाई हो गया।"),
      ]),
    ).not.toContain("success_after_failure:apply_job");
    // A later search came back empty: "none found" matches it.
    expect(
      sigs([
        sys,
        user("हाँ जी"),
        call("search_jobs"),
        result(JOBS),
        call("search_jobs"),
        result(NO_JOBS),
        bot("कोई नौकरी नहीं मिली।"),
      ]),
    ).not.toContain("none_after_results:search_jobs");
    // page=0 is a first page, not a placeholder.
    expect(
      sigs([sys, user("हाँ जी"), call("search_jobs", { page: 0 }), result(JOBS), bot("ये जॉब्स हैं।")]),
    ).not.toContain("placeholder_arg:search_jobs:page");
    expect(
      sigs([
        sys,
        user("हाँ जी"),
        call("create_profile", { age: 0 }),
        result(OK_WRITE),
        bot("ठीक है।"),
      ]),
    ).toContain("placeholder_arg:create_profile:age");
    // An HTML tag is markup, not a template blank.
    expect(internalText("ठीक है <br> आगे बढ़ते हैं")?.[0]).toBe("html");
    expect(internalText("आपके लिए <role> की जॉब है")?.[0]).toBe("template_blank");
  });

  it("audit 2026-11-23: a one-word answer ends a bot run; two-letter names are masked", () => {
    const steps = stepsOf([
      sys,
      bot("नाम?"),
      user("हाँ"),
      bot("उम्र?"),
      user("ok"),
      bot("शहर?"),
      user("हाँ"),
      bot("धन्यवाद।"),
    ]);
    expect(steps.maxBotRun).toBe(1);
    const silent = stepsOf([sys, bot("नमस्ते"), user("*No audio*"), bot("सुनाई दे रहा है?")]);
    expect(silent.maxBotRun).toBe(2);
    const named = stepsOf([sys, bot("Om ji, aapka application ho gaya")], {
      names: ["Om Prakash"],
    });
    expect(named.lastBotLine).not.toMatch(/\bOm\b/);
    expect(named.lastBotLine).toContain("ji"); // only the name goes
    const word = stepsOf([sys, bot("Room number batayein")], { names: ["Om"] });
    expect(word.lastBotLine).toContain("Room"); // never part of a longer word
  });
});

