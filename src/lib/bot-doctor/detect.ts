// Generic bot-issue detectors over one call's transcript (fixed rules, no AI). Pure: the scan job
// (issues.server.ts) runs them once per answered call and stores the findings; issues.ts groups
// them per bot. Nothing here knows a particular campaign's problems: each family looks for a
// kind of mistake (a failing tool, a claim the tool result contradicts, markup read aloud ...).
//
// Snippets are bot text or codes only, never the caller's words; names the call knows of and
// digit runs are masked, so a snippet can be shown without personal data.

/** Bump when a detector changes: every call is scanned again, newest first. */
export const DETECTOR_VERSION = 3;

export const FAMILIES = [
  "tool_error",
  "success_after_failure",
  "none_after_results",
  "internal_text",
  "repeated_line",
  "echo",
  "write_without_yes",
  "placeholder_arg",
  "malformed_tool",
  "unkept_promise",
  // Not an issue by itself: the value a tool got for a key, so issues.ts can spot a value that
  // is the same on nearly every call (a default the bot fills in instead of asking).
  "arg_value",
] as const;
export type Family = (typeof FAMILIES)[number];

export type Finding = {
  detector: Family;
  /** Stable key of the issue, e.g. "tool_error:apply_job:422:ACTION_LIMIT_REACHED". */
  signature: string;
  /** Index of the message in the transcript, and the transcript's length. */
  turn: number;
  turns: number;
  /** Bot text or a code, at most 120 characters, personal data masked. */
  snippet: string;
};

export type ToolCall = { id?: string; function?: { name?: unknown; arguments?: unknown } };
export type Message = {
  role?: unknown;
  content?: unknown;
  tool_calls?: ToolCall[];
  tool_call_id?: unknown;
};

export type CallMeta = {
  /** The bot's language ("Hindi", "Kannada", "English"); English instructions are only odd in the others. */
  language?: string | null;
  /** The bot's outputs for the call (call_details.outputs), parsed. */
  outputs?: Record<string, unknown> | null;
  /** Names known for the call (seeker name, contact name), masked in snippets. */
  names?: (string | null | undefined)[];
};

/** The transcript as a list of messages, or null when missing or unreadable. */
export function parseTranscript(text: string | null | undefined): Message[] | null {
  if (!text) return null;
  try {
    const t = JSON.parse(text) as unknown;
    return Array.isArray(t) ? (t.filter((m) => m && typeof m === "object") as Message[]) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Phrase lists (Hindi in Devanagari and Latin, Kannada, English).

/** The person agreed. Checked on the person's last two turns before a write. */
const YES =
  /(^|[^\p{L}\p{M}])(haan|haa|ha|han|yes|yeah|yep|ok|okay|theek|thik|sure|ji|bilkul|chalega|kar do|karo|हाँ|हां|हा|हम्म|जी|ठीक|ओके|बिल्कुल|बिलकुल|चलेगा|कर दो|करो|कर दीजिए|ज़रूर|जरूर|ಹೌದು|ಹೂಂ|ಹೂ|ಸರಿ|ಓಕೆ|ಆಯ್ತು|ಮಾಡಿ|ಬೇಕು)(?=$|[^\p{L}\p{M}])/iu;
/** A yes that outweighs a no in the same answer ("नहीं, ठीक है"); not politeness (जी) or verbs (करो). */
const STRONG_YES =
  /(^|[^\p{L}\p{M}])(haan|haa|han|yes|yeah|yep|ok|okay|theek|thik|sure|bilkul|chalega|हाँ|हां|ठीक|ओके|बिल्कुल|बिलकुल|चलेगा|ज़रूर|जरूर|ಹೌದು|ಸರಿ|ಓಕೆ|ಆಯ್ತು)(?=$|[^\p{L}\p{M}])/iu;
/** The person refused. "ना" only as the whole answer: elsewhere it is a tag ("बताइए ना"). */
const NO_WORD =
  /(^|[^\p{L}\p{M}])(no|nahi|nahin|nai|mat|नहीं|नही|नहि|मत|ನಹಿ|ಬೇಡ|ಇಲ್ಲ|ಬೇಡಾ)(?=$|[^\p{L}\p{M}])/iu;
const NO = { test: (u: string) => NO_WORD.test(u) || /^\s*ना[\s.!,।]*$/u.test(u) };
/** Agreed: a yes, but a no in the same answer counts only against a strong yes ("मत करो", "नहीं जी"). */
const saidYes = (u: string) => (NO.test(u) ? STRONG_YES.test(u) : YES.test(u));
/** The bot says a write went through. */
const SUCCESS =
  /कर दिया|कर दी|हो गया|हो गई|हो चुका|नोट कर|सेव कर|दर्ज कर|अप्लाई कर दिया|सफल|सबमिट कर|पोस्ट कर|ಆಗಿದೆ|ಮಾಡಲಾಗಿದೆ|ಮಾಡಿದ್ದೇನೆ|ನೋಂದಾಯಿಸ|ದಾಖಲಿಸ|successfully|has been (applied|saved|posted|updated|submitted|noted)|(i|we)('ve| have) (applied|saved|posted|updated|noted)|\bnoted\b|पहले से (ही )?(अप्लाई|आवेदन)|ಈಗಾಗಲೇ|already (applied|exists|registered)/i;
/** The bot hedges, as the tool error asks ("it may or may not have gone through"). */
const HEDGE =
  /शायद|पक्का नहीं|पता नहीं|दिक्कत|समस्या|परेशानी|नहीं हो पा|नहीं हुआ|नहीं हो सका|फिर से|बाद में|ಸಮಸ್ಯೆ|ತೊಂದರೆ|ಆಗಲಿಲ್ಲ|ಖಚಿತವಿಲ್ಲ|may or may not|not sure|problem|issue|couldn'?t|could not|failed/i;
/** The bot says nothing was found. */
const NONE =
  /कोई (भी )?(जॉब|नौकरी|काम|सर्विस|सेवा|कैंडिडेट|उम्मीदवार)[^।?.!]*नहीं|(जॉब|नौकरी|सर्विस|कैंडिडेट)[^।?.!]{0,20}(नहीं मिल|उपलब्ध नहीं)|नहीं मिल (रही|रहा|रहे|पा)|ಯಾವುದೇ [^.?!]*ಇಲ್ಲ|ಸಿಗುತ್ತಿಲ್ಲ|ಲಭ್ಯವಿಲ್ಲ|no (jobs?|services?|candidates?|openings?|results?)\b|(couldn'?t|could not|didn'?t) find (any )?(jobs?|services?|candidates?)/i;
/** The bot promises a follow-up: [kind, phrase]. */
const PROMISES: [string, RegExp][] = [
  [
    "message",
    /(एसएमएस|sms|मैसेज|मेसेज|message|व्हाट्सएप|व्हाट्सऐप|whatsapp|ವಾಟ್ಸಾಪ್|ಮೆಸೇಜ್|ಎಸ್ಎಂಎಸ್)[^।?.!]{0,40}(भेज|मिल जाएगा|मिलेगा|आ जाएगा|आएगा|send|ಕಳುಹಿಸ|ಬರುತ್ತ)/i,
  ],
  [
    "callback",
    /(वापस|दोबारा|फिर से|बाद में)[^।?.!]{0,25}(कॉल|फ़ोन|फोन)[^।?.!]{0,15}(करेंगे|करूंगी|करूँगी|करूंगा|करेगी|करेगा|किया जाएगा)|call you back|ಮತ್ತೆ [^.?!]{0,20}ಕರೆ ಮಾಡ/i,
  ],
  [
    "team_contact",
    /(टीम|कंपनी|एचआर|hr|employer|recruiter|ತಂಡ|ಕಂಪನಿ)[^।?.!]{0,40}(संपर्क करेगी|संपर्क करेंगे|कॉल करेगी|कॉल करेंगे|contact you|will call|ಸಂಪರ್ಕಿಸ)/i,
  ],
];
/** A write: a tool whose name says it changes something. */
const WRITE =
  /^(apply|record|create|update|close|connect|save|submit|book|register|delete|cancel|set|post|mark)_/i;
/** Writes that need the person's yes first: consent, applications, postings, closing. */
const NEEDS_YES = /consent|apply|create_job|post_|close|delete|cancel|connect|submit|book/i;
/** A tool that returns a list the bot should report. */
const LIST_TOOL = /job|search|service|provider|recommend|candidate|list|find/i;
/** Arguments whose value says nothing (sent instead of asking). */
const PLACEHOLDER =
  /^(na|n\/a|n\.a\.?|none|null|nil|undefined|unknown|not available|not known|-+|\?+|x+|\[.*\]|\{.*\}|<.*>)$/i;
// "age" as its own word or a camelCase end (candidateAge), never inside page/stage/message.
const NUMERIC_KEY = /(^|_)(age|salary|experience|positions?)|salary/i;
const numericKey = (k: string) => NUMERIC_KEY.test(k) || /[a-z]Age$/.test(k);
/** Keys whose value is kept (arg_value) to spot a value that never changes. Never names or phones. */
const VALUE_KEYS =
  /^(location|city|area|district|state|role|title|query|workExperience|experience|education|qualification|collegeQualification|salary|salaryMin|salaryMax|gender|shift|jobType)$/i;
/** Meta words that only appear when the model speaks its instructions or reasoning. */
// Phrases, not single words: job titles ("Sales Assistant") and product words ("AI assistant",
// "tool") are spoken on purpose.
const META =
  /\b(the user|user (said|says|wants|response|asked)|tool calls?|function calls?|call the (tool|function)|calling the|(i|we) need to|need to (ask|call|check|confirm)|should (ask|call|say|confirm)|must (ask|call|say)|wait(ing)? for (the )?(user|response|reply)|next step|system prompt|instructions?|json|previous turn|respond (with|in)|no tool calls?)\b/i;

// ---------------------------------------------------------------------------------------------

const text = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : JSON.stringify(v));
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
const wordsOf = (s: string) => norm(s).split(" ").filter(Boolean);

/** Share of the longer line's distinct words also in the other line. */
export function similarity(a: string, b: string): number {
  const A = new Set(wordsOf(a));
  const B = new Set(wordsOf(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.max(A.size, B.size);
}

/** The person said something: two or more words besides greetings and Raya's *silence* marks. */
/** The person said anything at all ("haan" too), not just a silence marker. */
const replied = (u: string) => wordsOf(u.replace(/\*[^*]*\*/g, " ")).length > 0;
const substantive = (u: string) =>
  wordsOf(u.replace(/\*[^*]*\*/g, " ")).filter((w) => !/^(hello|helo|hi|हेलो|हैलो|हलो|ಹಲೋ)$/.test(w))
    .length >= 2;

/** The call's masker: its known names plus names the bot sent to tools (person, hiring manager). */
function callMasker(messages: Message[], meta: CallMeta) {
  const toolNames = messages.flatMap((m) =>
    (m.tool_calls ?? []).flatMap((tc) =>
      Object.entries(parseArgs(tc.function?.arguments))
        .filter(([k, v]) => /name/i.test(k) && typeof v === "string")
        .map(([, v]) => v as string),
    ),
  );
  return masker([...(meta.names ?? []), ...toolNames]);
}

/** FNV-1a, 32 bits: short stable keys for lines and signatures. */
export function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** A bot line's key: its words without digits; `words` keeps only the first n (a line cluster). */
export function lineKey(line: string, words = Infinity): string {
  const w = wordsOf(line.replace(/\d+/g, " ")).filter((x) => x !== "…");
  return w.length ? fnv(w.slice(0, words).join(" ")).toString(16).padStart(8, "0") : "";
}

/** Bot sentences of 4+ words (the units "the bot now says ..." compares). */
export function sentencesOf(line: string): string[] {
  return line
    .split(/[।॥.?!]+/)
    .map((s) => s.trim())
    .filter((s) => wordsOf(s.replace(/\d+/g, " ")).length >= 4);
}

/** What the comparison layer needs from one call, without the caller's words. */
export type CallSteps = {
  /** The bot's last line (masked, ≤120 characters) and its key (first 8 words): where people left. */
  lastBotLine: string;
  lastBotHash: string;
  /** Tool names in order, ">"-joined. */
  toolSeq: string;
  /** Distinct keys of the bot's sentences, space-joined. */
  lineHashes: string;
  toolCount: number;
  /** Most times one tool was called in a row. */
  maxToolRepeat: number;
  /** Most bot lines in a row with no reply from the person. */
  maxBotRun: number;
  /** Index of the bot's last line, the transcript's length, and how many lines the bot said. */
  lastTurn: number;
  turns: number;
  botLines: number;
};

/** The bot sentence (masked, ≤120 characters) whose key is `hash`, for a pattern's title. */
export function sentenceFor(messages: Message[], hash: string, meta: CallMeta = {}): string | null {
  const mask = callMasker(messages, meta);
  for (const m of messages)
    if (text(m.role) === "assistant")
      for (const s of sentencesOf(mask(text(m.content), Infinity)))
        if (lineKey(s) === hash) return mask(s);
  return null;
}

export function stepsOf(messages: Message[], meta: CallMeta = {}): CallSteps {
  const mask = callMasker(messages, meta);
  const tools: string[] = [];
  const hashes = new Set<string>();
  let last = "";
  let lastTurn = 0;
  let botLines = 0;
  let run = 0;
  let maxBotRun = 0;
  for (const [i, m] of messages.entries()) {
    const role = text(m.role);
    if (role === "assistant") {
      for (const tc of m.tool_calls ?? [])
        tools.push(text(tc.function?.name).replace(/[^A-Za-z0-9_].*$/s, "") || "?");
      const c = text(m.content).trim();
      if (c) {
        last = c;
        lastTurn = i;
        botLines++;
        maxBotRun = Math.max(maxBotRun, ++run);
        for (const s of sentencesOf(mask(c, Infinity)))
          if (hashes.size < 40) hashes.add(lineKey(s));
      }
    } else if (role === "user" && replied(text(m.content))) run = 0;
  }
  let maxToolRepeat = 0;
  for (let i = 0, r = 0; i < tools.length; i++) {
    r = i > 0 && tools[i] === tools[i - 1] ? r + 1 : 1;
    maxToolRepeat = Math.max(maxToolRepeat, r);
  }
  const lastBotLine = last ? mask(last) : "";
  return {
    lastBotLine,
    lastBotHash: lastBotLine ? lineKey(lastBotLine, 8) : "",
    toolSeq: tools.slice(0, 40).join(">"),
    lineHashes: [...hashes].join(" "),
    toolCount: tools.length,
    maxToolRepeat,
    maxBotRun,
    lastTurn,
    turns: messages.length,
    botLines,
  };
}

function masker(names: CallMeta["names"]) {
  const esc = (p: string) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const words = (names ?? []).flatMap((n) => String(n ?? "").split(/\s+/));
  // 3+ letters: anywhere (names get suffixes like "ji"); 2 letters ("Om"): only as a whole word.
  const long = words.filter((p) => p.length >= 3).map(esc);
  const short = words
    .filter((p) => p.length === 2)
    .map((p) => `(?<![\\p{L}\\p{M}])${esc(p)}(?![\\p{L}\\p{M}])`);
  const parts = [...long, ...short];
  const re = parts.length ? new RegExp(parts.join("|"), "giu") : null;
  return (s: string, cap = 120) => {
    let out = s
      .replace(/\d[\d\s-]{5,}\d/g, "…")
      .replace(/\s+/g, " ")
      .trim();
    if (re) out = out.replace(re, "…");
    return out.length > cap ? `${out.slice(0, cap - 1)}…` : out;
  };
}

function parseArgs(v: unknown): Record<string, unknown> {
  if (v && typeof v === "object") return v as Record<string, unknown>;
  try {
    const o = JSON.parse(String(v ?? "{}")) as unknown;
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** What a tool result says went wrong: [signature part, snippet], or null when it worked. */
export function toolFailure(result: string): [string, string] | null {
  const http = /HTTP\s*(\d{3})/.exec(result);
  const code = /\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\b/.exec(
    result.replace(/__RAYA_TOOL_DEBUG__/g, " "),
  );
  if (http && Number(http[1]) >= 400) {
    const c = code?.[1] ?? "";
    return [`${http[1]}:${c || "-"}`, `HTTP ${http[1]}${c ? ` ${c}` : ""}`];
  }
  if (/<!DOCTYPE|<html/i.test(result)) return ["html", "a web page instead of data"];
  if (/^\s*\[Error\b/i.test(result)) {
    const ex = /Exception:\s*([A-Za-z ]{3,60})/.exec(result)?.[1]?.trim();
    return [code?.[1] ? `error:${code[1]}` : "error", ex ? `Exception: ${ex}` : "error"];
  }
  return null;
}

/** A tool result holding a non-empty list (JSON or Python repr, as Raya relays them). */
export function hasResults(result: string): boolean {
  if (/['"](items|results|jobs|data)['"]\s*:\s*\[\s*[{'"\d]/.test(result)) return true;
  const total = /['"]total['"]\s*:\s*(\d+)/.exec(result);
  return !!total && Number(total[1]) > 0;
}

/** Markup or instructions spoken aloud: [kind, matched text]. */
export function internalText(content: string, language?: string | null): [string, string] | null {
  const checks: [string, RegExp][] = [
    ["special_token", /<\|[a-z_]+\|>|<\/?s>|\[\/?INST\]/i],
    [
      "html",
      /<\/?(?:blockquote|br|p|div|span|b|i|u|em|strong|ul|ol|li|speak|break|prosody)\b[^>]*>/i,
    ],
    // After html: <br> or <em> is markup, not a blank to fill.
    ["template_blank", /\{\{?\s*[A-Za-z_]+\s*\}?\}|\[[a-z_][a-z_ ]{1,24}\]|<[a-z_]{2,24}>/],
    [
      "stage_direction",
      /\[[A-Z][A-Za-z']*(?: [A-Za-z']+){0,6}\]|\((?:waiting|awaiting|no (?:further )?response|pause|silence|laughs?)[^)]{0,30}\)/i,
    ],
    ["json", /\{\s*["'][A-Za-z_]+["']\s*:/],
    ["markdown", /\*\*[^*\n]{1,60}\*\*|^\s*#{1,3} |^\s*[-*] /m],
    ["bracketed_text", /\[[ऀ-ॿಀ-೿][^\][]{1,39}\]/],
  ];
  for (const [kind, re] of checks) {
    const m = re.exec(content);
    if (m) return [kind, m[0]];
  }
  // A run of 4+ English words with a meta word, in a bot that speaks Hindi or Kannada.
  if (language && !/english/i.test(language) && /[ऀ-ॿಀ-೿]/.test(content)) {
    for (const run of content.match(/[A-Za-z][A-Za-z']*(?:[ ,]+[A-Za-z][A-Za-z']*){3,}/g) ?? [])
      if (META.test(run)) return ["english_instruction", run];
  }
  return null;
}

/**
 * Every finding in one call. Signatures are stable across calls so they group into issues.
 * At most one finding per signature per call (the first), except arg_value (one per key).
 */
export function detect(messages: Message[], meta: CallMeta = {}): Finding[] {
  const turns = messages.length;
  const mask = callMasker(messages, meta);
  const out: Finding[] = [];
  const seen = new Set<string>();
  const add = (detector: Family, signature: string, turn: number, snippet: string) => {
    if (seen.has(signature)) return;
    seen.add(signature);
    out.push({ detector, signature, turn, turns, snippet: mask(snippet) });
  };

  const pending = new Map<string, string>(); // tool_call_id -> tool name
  const userTurns: string[] = [];
  // normalised line -> times said (counting repeats after an answer), where, and the line
  const botLines = new Map<string, { times: number; users: number; turn: number; line: string }>();
  const opening = new Set<string>(); // the bot's first three lines (greeting, introduction)
  let botSaid = 0;
  let lastBot = "";
  let failedWrite: string | null = null; // a write that just failed, until the bot speaks
  let listed: string | null = null; // a list tool that just returned results
  let wroteOk = false;
  let sinceWrite = 0; // userTurns index after the last write
  const promises: [string, number, string][] = [];

  messages.forEach((m, i) => {
    const role = text(m.role);
    const content = text(m.content);
    if (role === "assistant") {
      for (const tc of m.tool_calls ?? []) {
        const raw = text(tc.function?.name);
        const name = raw.replace(/[^A-Za-z0-9_].*$/s, "") || "?";
        if (tc.id) pending.set(String(tc.id), name);
        if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(raw))
          add("malformed_tool", `malformed_tool:${name}`, i, raw.slice(0, 60));
        const args = parseArgs(tc.function?.arguments);
        // The yes may come a few turns before the write (the bot asks age or reads back first):
        // any yes since the previous write counts. A no in the last answer is worse.
        if (WRITE.test(name) && NEEDS_YES.test(name)) {
          const last = userTurns[userTurns.length - 1] ?? "";
          // "No" is the answer that asks for a close ("Do you still need people?" "No").
          const closing = /close|cancel|delete/i.test(name);
          const agreed = (u: string) => saidYes(u) || (closing && NO.test(u));
          if (NO.test(last) && !saidYes(last) && !closing)
            add("write_without_yes", `write_without_yes:${name}:after_no`, i, name);
          else if (!userTurns.slice(sinceWrite).some(agreed))
            add("write_without_yes", `write_without_yes:${name}`, i, name);
        }
        if (WRITE.test(name) && NEEDS_YES.test(name)) sinceWrite = userTurns.length;
        for (const [k, v] of Object.entries(args)) {
          if (k === "hold_message") continue;
          if (typeof v === "number" && v === 0 && numericKey(k))
            add("placeholder_arg", `placeholder_arg:${name}:${k}`, i, `${k}=0`);
          else if (typeof v === "string" && PLACEHOLDER.test(v.trim()))
            add(
              "placeholder_arg",
              `placeholder_arg:${name}:${k}`,
              i,
              `${k}="${v.trim().slice(0, 30)}"`,
            );
          if (
            WRITE.test(name) &&
            VALUE_KEYS.test(k) &&
            v !== null &&
            v !== "" &&
            typeof v !== "object"
          )
            add("arg_value", `arg_value:${name}:${k}`, i, String(v).slice(0, 60));
        }
      }
      if (content.trim()) {
        const leak = internalText(content, meta.language);
        if (leak) add("internal_text", `internal_text:${leak[0]}`, i, leak[1]);
        if (failedWrite && SUCCESS.test(content) && !HEDGE.test(content))
          add("success_after_failure", `success_after_failure:${failedWrite}`, i, content);
        if (listed && NONE.test(content))
          add("none_after_results", `none_after_results:${listed}`, i, content);
        failedWrite = null;
        listed = null;
        // Loops: the same long line again after the person answered. Read-backs (the person's own
        // words) are meant to repeat; re-asking someone who stayed silent is not a loop.
        const key = norm(content);
        if (wordsOf(content).length >= 6) {
          const prev = botLines.get(key);
          if (!prev)
            botLines.set(key, { times: 1, users: userTurns.length, turn: i, line: content });
          else if (
            userTurns.slice(prev.users).some(substantive) &&
            !userTurns.some((u) => similarity(u, content) >= 0.4)
          )
            botLines.set(key, {
              times: prev.times + 1,
              users: userTurns.length,
              turn: i,
              line: content,
            });
          else prev.users = userTurns.length;
        }
        // The goodbye to a voicemail ("we will call you back") is a retry, not a promise to a person.
        if (!/voicemail|वॉइसमेल|ವಾಯ್ಸ್‌ಮೇಲ್/i.test(content))
          for (const [kind, re] of PROMISES)
            if (re.test(content)) promises.push([kind, i, content]);
        if (botSaid++ < 3) opening.add(key);
        lastBot = content;
      }
    } else if (role === "tool") {
      const name = pending.get(text(m.tool_call_id)) ?? "?";
      const fail = toolFailure(content);
      if (fail) {
        add("tool_error", `tool_error:${name}:${fail[0]}`, i, fail[1]);
        if (WRITE.test(name)) failedWrite = name;
      } else {
        if (WRITE.test(name)) {
          wroteOk = true;
          failedWrite = null; // a retry that went through: "done" is true
        }
        // The latest search decides: an empty one makes "none found" right.
        if (LIST_TOOL.test(name)) listed = hasResults(content) ? name : null;
      }
    } else if (role === "user") {
      // The person "says" the bot's last line back: the bot hears itself (echo, or a speakerphone).
      if (
        lastBot &&
        wordsOf(lastBot).length >= 7 &&
        wordsOf(content).length >= 7 &&
        similarity(content, lastBot) >= 0.8
      )
        add("echo", "echo", i, lastBot);
      // Raya marks silence as the person's words ("*No audio/User is speaking softly*").
      userTurns.push(content.replace(/\*[^*]*\*/g, " ").trim());
    }
  });

  for (const [key, l] of botLines)
    if (l.times >= 2) {
      const kind = opening.has(key) ? "opening" : l.times >= 3 ? "loop" : "other";
      add("repeated_line", `repeated_line:${kind}`, l.turn, l.line);
    }

  // A promise is kept when the bot recorded the follow-up in its outputs, or a write went through.
  const recorded = (keys: RegExp) =>
    Object.entries(meta.outputs ?? {}).some(
      ([k, v]) =>
        keys.test(k) &&
        v !== null &&
        v !== false &&
        v !== 0 &&
        !/^(no|false|none|null|na|n\/a|not available|0|)$/i.test(String(v).trim()),
    );
  const callbackKept = recorded(/callback|call_later|slot/i);
  const followUpKept = callbackKept || recorded(/interest|connect|referr|consent/i);
  for (const [kind, i, line] of promises) {
    const kept = kind === "callback" ? callbackKept : wroteOk || followUpKept;
    if (!kept) add("unkept_promise", `unkept_promise:${kind}`, i, line);
  }
  return out;
}

