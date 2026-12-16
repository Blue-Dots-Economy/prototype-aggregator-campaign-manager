// How a detector finding reads as an issue in the owner's sheet format: title, category,
// priority, what happens, why it matters, recommended fix, a stable short ID, and the verdict for
// a campaign against the same bot's previous one. Pure: shared by the server and the pages.
import { fnv, type Family } from "./detect";
import { OUTCOME_TEXT, WATCHED } from "./outcome";

/** Comparison-layer families (patterns.ts): found by comparing a bot with its own history. */
export const PATTERN_FAMILIES = [
  "hangup",
  "new_line",
  "new_steps",
  "jump",
  "shift",
  "outlier",
] as const;
type PatternFamily = (typeof PATTERN_FAMILIES)[number];
/** arg_constant is aggregation-only: a tool argument with nearly the same value on every call. */
export type IssueFamily = Exclude<Family, "arg_value"> | "arg_constant" | PatternFamily;
export type Kind = "Rule" | "Pattern";
export type Priority = "High" | "Mid" | "Low";
/** Review: a pattern that may be an intended script change; someone has to look. */
export type Verdict = "Fail" | "Clear" | "New" | "Too few" | "Review";

export const kindOf = (signature: string): Kind =>
  (PATTERN_FAMILIES as readonly string[]).includes(familyOf(signature)) ? "Pattern" : "Rule";

/** A campaign needs this many scanned answered calls before its verdict means anything. */
export const MIN_CALLS = 30;

const MS_DAY = 86_400_000;
export const shiftDay = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * MS_DAY).toISOString().slice(0, 10);

/** Tools whose writes need the person's agreement: consent, applications, postings. */
const CONSENT_TOOL = /consent|apply|create_job|post_|close_job/i;
const WRITE_TOOL =
  /^(apply|record|create|update|close|connect|save|submit|book|register|delete|cancel|set|post|mark)_/i;

const PREFIX: Record<IssueFamily, string> = {
  tool_error: "T",
  success_after_failure: "S",
  none_after_results: "N",
  internal_text: "I",
  repeated_line: "R",
  echo: "E",
  write_without_yes: "W",
  placeholder_arg: "P",
  arg_constant: "C",
  malformed_tool: "M",
  unkept_promise: "U",
  hangup: "H",
  new_line: "L",
  new_steps: "Q",
  jump: "J",
  shift: "D",
  outlier: "O",
};

export const CATEGORY: Record<IssueFamily, string> = {
  tool_error: "API / tool error",
  success_after_failure: "Wrong information",
  none_after_results: "Wrong information",
  internal_text: "Speech",
  repeated_line: "Conversation flow",
  echo: "Audio",
  write_without_yes: "Consent",
  placeholder_arg: "Data quality",
  arg_constant: "Data quality",
  malformed_tool: "Model output",
  unkept_promise: "Wrong information",
  hangup: "Drop-off",
  new_line: "Script change",
  new_steps: "Script change",
  jump: "Changed vs history",
  shift: "Changed vs history",
  outlier: "Outlier calls",
};

/** The family of a signature ("tool_error:apply_job:..." -> "tool_error"). */
export const familyOf = (signature: string) => signature.split(":")[0] as IssueFamily;

/**
 * A short ID that stays the same for a signature on every bot and every day (family letter and
 * three base-36 characters of an FNV-1a hash), so the sheet and the page can refer to it.
 */
export function issueId(signature: string): string {
  const code = (fnv(signature) % 46_656).toString(36).toUpperCase().padStart(3, "0");
  return `${PREFIX[familyOf(signature)] ?? "X"}-${code}`;
}

/**
 * IDs are a 3-character hash, so two signatures of one bot can share one. The first by signature
 * keeps it; the others get "-2", "-3" (stable while the same issues collide), so each row has its
 * own ID in the URL and the sheet.
 */
export function uniqueIds<T extends { id: string; agent: string; signature: string }>(
  list: T[],
): T[] {
  const groups = new Map<string, string[]>();
  for (const i of list) {
    const k = `${i.agent}|${i.id}`;
    const sigs = groups.get(k) ?? [];
    if (!sigs.includes(i.signature)) sigs.push(i.signature);
    groups.set(k, sigs);
  }
  return list.map((i) => {
    const sigs = [...(groups.get(`${i.agent}|${i.id}`) ?? [])].sort();
    const n = sigs.indexOf(i.signature);
    return n > 0 ? { ...i, id: `${i.id}-${n + 1}` } : i;
  });
}

/** Funnel rates and outcome shares the change test watches, besides each rule issue's rate. */
export const FUNNEL: Record<string, string> = {
  "funnel:answered": "Share of calls answered",
  "funnel:engaged": "Share of answered calls engaged",
  "funnel:applied": "Share of answered calls that applied",
  ...Object.fromEntries(
    WATCHED.map((o) => [`outcome:${o}`, `Share of answered calls: ${OUTCOME_TEXT[o]}`]),
  ),
};

export type IssueText = { title: string; what: string; why: string; fix: string };

const SPOKEN: Record<string, string> = {
  template_blank: "a template blank",
  stage_direction: "a stage direction",
  special_token: "model control tokens",
  json: "JSON",
  html: "HTML tags",
  markdown: "markdown formatting",
  bracketed_text: "text in brackets",
  english_instruction: "its English instructions or reasoning",
};

/**
 * Plain-English text for an issue. `snippet` is a stored code or bot fragment; only families whose
 * snippet is a code or markup (never a whole bot line, which can carry a person's details) quote it.
 */
export function describe(
  signature: string,
  snippet: string | null,
  share?: number,
  /** Patterns: the share now and in the history. */
  rates?: { now: number; before: number | null },
): IssueText {
  const [family, a = "", b = "", c = ""] = signature.split(":");
  const s = snippet ?? "";
  const quoted = s.replace(/^["'“”]+|["'“”]+$/g, "").slice(0, 80);
  const pc = (v: number) => `${Math.round(v * 100)}%`;
  const vs = rates
    ? rates.before === null
      ? ` (${pc(rates.now)} of answered calls)`
      : ` (${pc(rates.before)} before, ${pc(rates.now)} now)`
    : "";
  switch (family as IssueFamily) {
    case "hangup":
      return {
        title: `Callers hang up right after: "${quoted}"`,
        what: `This was the bot's last line on these calls: the person left right after it${vs}.`,
        why: "A line that ends many calls loses people at that step.",
        fix: "Listen to the examples at the end of the call: shorten or rephrase the line, or answer what the person asked just before.",
      };
    case "new_line":
      return {
        title: `New: the bot now says "${quoted || "a new sentence"}"`,
        what: `A sentence the bot did not say before${vs}.`,
        why: "Could be an intended script change, or the model improvising: check it is meant.",
        fix: "Review: if it is not in the script, tighten the prompt.",
      };
    case "new_steps": {
      const steps = signature.slice("new_steps:".length).split(">").join(" → ");
      return {
        title: `New step order: ${steps}`,
        what: `The bot now calls its tools in this order${vs}.`,
        why: "A changed order can skip a step (consent before apply, profile before search).",
        fix: "Review against the script; if unintended, fix the order in the prompt.",
      };
    }
    case "jump": {
      const inner = signature.split(":").slice(2).join(":");
      const what = inner.startsWith("reach:")
        ? `Calls that reach ${inner.slice(6)}`
        : describe(inner, null).title;
      return {
        title: `Changed vs history (${a === "up" ? "up" : "down"}): ${what}`,
        what: `${what}${vs}.`,
        why: "A big move after a change (prompt, data, API) usually means something broke or got fixed.",
        fix: "Compare an example from before and after; find what changed in the script, the contacts or the API.",
      };
    }
    case "shift": {
      const inner = signature.split(":").slice(1).join(":");
      const what = FUNNEL[inner] ?? describe(inner, null).title;
      const r = rates ? `${pc(rates.before ?? 0)} → ${pc(rates.now)}` : "";
      return {
        title: `Changed on ${s}: ${what} ${r}`.trim(),
        what: `On ${s}, ${what.toLowerCase()} was ${pc(rates?.now ?? 0)} against ${pc(rates?.before ?? 0)} in the 30 days before (two-sample proportion test, |z| ≥ 3).`,
        why: "A real shift, not noise: something changed that day (script, contacts, API or audience).",
        fix: "Compare a call from that day with one from before; check what was changed on or just before that day.",
      };
    }
    case "outlier":
      return {
        title:
          a === "tool_count"
            ? `Calls with unusually many tool calls (over ${s || "the 99th percentile"})`
            : a === "tool_repeat"
              ? "The same tool called 3+ times in a row"
              : "4+ bot lines in a row without a reply",
        what: `Calls far from this bot's usual shape${vs}.`,
        why: "Usually a retry loop or the bot talking over silence; costly and confusing.",
        fix: "Open the examples: add a stop after a failed tool, and a short goodbye after silence.",
      };
    case "tool_error": {
      const code = /^\d{3}$/.test(b) ? `HTTP ${b}${c && c !== "-" ? ` ${c}` : ""}` : "an error";
      const what = b === "html" ? "a web page instead of data" : s || code;
      return {
        title: `${a} fails: ${what}`,
        what: `The ${a} tool answered ${what} instead of a result.`,
        why: WRITE_TOOL.test(a)
          ? "What the person asked for (application, consent, profile or posting) may not be saved, and the bot has to cover for it."
          : "The bot cannot read what it needs, so the call goes on with missing information.",
        fix:
          b === "html"
            ? `Check the ${a} tool's URL and login in the agent's settings: an HTML page is an error or sign-in page.`
            : `Take the error code to the backend team; make the script handle it (say what happened, do not retry or pretend it worked).`,
      };
    }
    case "success_after_failure":
      return {
        title: `Says it worked after ${a} failed`,
        what: `${a} returned an error, then the bot told the person it was done (or already done).`,
        why: "The person believes it went through when nothing may be saved; outputs overcount success.",
        fix: `In the prompt: after a ${a} error, say it may not have gone through and offer to try again later; never confirm.`,
      };
    case "none_after_results":
      return {
        title: `Says nothing was found though ${a} returned results`,
        what: `${a} returned a non-empty list, then the bot said there was nothing.`,
        why: "The person loses options that exist.",
        fix: `Check how the prompt filters ${a} results (role, place) and have the bot say what it found.`,
      };
    case "internal_text":
      return {
        title: `Speaks ${SPOKEN[a] ?? "internal text"}${s ? ` (${s.slice(0, 40)})` : ""}`,
        what: `The bot said ${s ? `"${s}"` : "internal text"} aloud.`,
        why: "The person hears text meant for the system: the bot sounds broken and loses trust.",
        fix:
          a === "template_blank"
            ? "Fill the variable before the call (check the contact column it comes from) or take it out of the script."
            : "Add to the prompt: never say notes in brackets, tags, code or instructions aloud; check the output filter.",
      };
    case "repeated_line":
      return {
        title:
          a === "opening"
            ? "Repeats its opening after the person answered"
            : a === "loop"
              ? "Says the same line three or more times (loop)"
              : "Repeats a line after the person answered",
        what: "The bot said the same long line again although the person had answered in between.",
        why: "The person feels unheard and hangs up.",
        fix: "Open an example at that time: usually the answer was not understood or the script has no branch for it; add one.",
      };
    case "echo":
      return {
        title: "Hears its own voice (the person's line repeats the bot's)",
        what: "What the person 'said' matches the bot's previous long line word for word.",
        why: "The bot answers itself and the conversation derails.",
        fix: "Check echo cancellation and barge-in for this agent in Raya; raise the speech threshold.",
      };
    case "write_without_yes":
      return {
        title:
          b === "after_no"
            ? `Calls ${a} right after the person said no`
            : `Calls ${a} without a yes`,
        what:
          b === "after_no"
            ? `The person's last answer was a no, and the bot called ${a}.`
            : `No yes from the person since the bot's last such action, and the bot called ${a}.`,
        why: "A consent, application or posting may be recorded without the person's agreement.",
        fix: `In the prompt: ask a yes/no question and call ${a} only after a clear yes.`,
      };
    case "placeholder_arg":
      return {
        title: `Sends a placeholder ${b} to ${a}${s ? ` (${s})` : ""}`,
        what: `The bot sent ${s || `an empty ${b}`} to ${a} instead of asking for it.`,
        why: "Wrong data is saved, or the API rejects the call.",
        fix: `Ask for ${b} before calling ${a}, or leave it out; validate it in the tool's schema.`,
      };
    case "arg_constant":
      return {
        title: `Sends the same ${b} to ${a} on almost every call${s ? ` ("${s}")` : ""}`,
        what: `${share ? `${Math.round(share * 100)}% of` : "Nearly all"} the ${a} calls carry the same ${b}.`,
        why: "A default filled in instead of asked makes every profile or posting say the same thing.",
        fix: `Check that the bot asks for ${b} and passes the answer, not a value from the script.`,
      };
    case "malformed_tool":
      return {
        title: `Calls a tool with a broken name${s ? ` (${s.slice(0, 40)})` : ""}`,
        what: "The model wrote extra text into the tool name, so the tool was not found.",
        why: "The action is lost and the bot often goes silent or improvises.",
        fix: "A model output problem: report it to Raya with the example; check the model and temperature of this agent.",
      };
    case "unkept_promise":
      return {
        title:
          a === "callback"
            ? "Promises a callback that is not recorded"
            : a === "message"
              ? "Promises a message (SMS, WhatsApp) that nothing sends"
              : "Promises the team will get in touch, but records nothing",
        what: "The bot promised a follow-up, and neither its outputs nor a tool recorded it.",
        why: "The person waits for a call or message that never comes.",
        fix: "Record the follow-up (an output field or a tool) whenever the bot promises it, or take the promise out of the script.",
      };
    default:
      return { title: signature, what: "", why: "", fix: "" };
  }
}

/**
 * High: wrong claims, internal text spoken, writes without a yes, or anything on a consent,
 * application or posting tool; or 5%+ of answered calls with 10+ calls. Mid: 2%+. Low: the rest.
 */
export function priorityOf(signature: string, calls: number, of: number): Priority {
  const family = familyOf(signature);
  const tool = signature.split(":")[1] ?? "";
  const rate = of ? calls / of : 0;
  if (family === "hangup") return rate >= 0.2 ? "High" : "Mid";
  if (["new_line", "new_steps", "jump", "shift"].includes(family)) return "Mid";
  if (family === "outlier") return tool === "tool_repeat" ? "Mid" : "Low";
  // A constant value may be right (one city per campaign): worth a look, never urgent.
  if (family === "arg_constant") return rate >= 0.02 ? "Mid" : "Low";
  if (
    family === "success_after_failure" ||
    family === "internal_text" ||
    family === "write_without_yes" ||
    CONSENT_TOOL.test(tool) ||
    (rate >= 0.05 && calls >= 10)
  )
    return "High";
  return rate >= 0.02 ? "Mid" : "Low";
}

/** A campaign against the bot's previous campaign: still there, gone, new, or too few calls. */
export function verdictOf(
  now: { n: number; of: number },
  prev: { n: number; of: number } | null,
): Verdict {
  if (now.of < MIN_CALLS) return "Too few";
  if (now.n > 0) return prev && prev.n > 0 ? "Fail" : "New";
  return "Clear";
}

export type HistoryRow = {
  batchId: string;
  name: string | null;
  day: string;
  calls: number;
  of: number;
  verdict: Verdict;
};

/**
 * "When and why it failed", per campaign: each campaign of the bot in scope (oldest first, the
 * last `keep`) with the calls that had the issue, and its verdict against the campaign before.
 */
export function campaignHistory(
  campaigns: { batchId: string; name: string | null; day: string; of: number }[],
  calls: Map<string, number>,
  keep = 10,
): HistoryRow[] {
  const list = [...campaigns].sort(
    (a, b) => a.day.localeCompare(b.day) || a.batchId.localeCompare(b.batchId),
  );
  return list
    .map((c, i) => {
      const n = calls.get(c.batchId) ?? 0;
      // Against the latest earlier campaign big enough to compare with (as previousBatch).
      const p = list
        .slice(0, i)
        .reverse()
        .find((x) => x.of >= MIN_CALLS);
      const prev = p ? { n: calls.get(p.batchId) ?? 0, of: p.of } : null;
      return { ...c, calls: n, verdict: verdictOf({ n, of: c.of }, prev) };
    })
    .slice(-keep);
}

const mss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Roughly when in the call a turn happened (transcripts have no times): "m:ss–m:ss". */
export function timeInCall(turn: number, turns: number, durationS: number): string {
  if (!turns || !durationS) return "";
  const from = (turn / turns) * durationS;
  const to = Math.min(durationS, ((turn + 1) / turns) * durationS);
  return `${mss(from)}–${mss(to)}`;
}

