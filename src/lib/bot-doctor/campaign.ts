// Bot Doctor on the campaign data (call_rows): turn each stored transcript into detector messages,
// run the fixed rules (detect.ts) and group the findings into issues per signature. Pure.
import { detect, type Message } from "./detect";
import { maskPhonesInText } from "../mask-phone";
import { CATEGORY, describe, familyOf, issueId, priorityOf, type Priority } from "./issues";

export type DoctorCallRow = {
  call_id: string;
  program: string;
  campaign_date: string | null;
  city_campaign: string | null;
  language: string | null;
  data: unknown;
};

export type DoctorIssue = {
  id: string;
  signature: string;
  title: string;
  what: string;
  why: string;
  fix: string;
  category: string;
  priority: Priority;
  /** Calls with this finding, and calls read in the same period. */
  calls: number;
  of: number;
  examples: { callId: string; program: string; snippet: string }[];
  bots: { bot: string; calls: number }[];
  days: { day: string; calls: number }[];
};

export type DoctorBot = { bot: string; read: number; withIssue: number };

export type DoctorSummary = {
  /** Calls fetched, calls with a readable transcript, calls with at least one finding. */
  fetched: number;
  read: number;
  withIssue: number;
  issues: DoctorIssue[];
  bots: DoctorBot[];
};

/** The transcript in call_rows.data (or its raw copy), as stored: text or a JSON list. */
export function transcriptOf(data: unknown): unknown {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const raw = (d.raw ?? {}) as Record<string, unknown>;
  for (const k of ["call_transcript", "transcript"]) {
    const v = d[k] ?? raw[k];
    if (v != null && String(v).trim() !== "") return v;
  }
  return null;
}

/** The call row's own fields (data.raw under data), minus the transcript: what the bot recorded for the call. */
export function outputsOf(data: unknown): Record<string, unknown> | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const raw = d.raw && typeof d.raw === "object" ? (d.raw as Record<string, unknown>) : {};
  const { call_transcript: _t, transcript: _u, raw: _r, ...rest } = { ...raw, ...d };
  return rest;
}

const roleOf = (speaker: string): string | null => {
  const s = speaker.trim().toLowerCase();
  if (/^(assistant|bot|agent|ai)$/.test(s)) return "assistant";
  if (/^(user|employer|customer|human|caller)$/.test(s)) return "user";
  if (s === "tool") return "tool";
  // shortcut: "Speaker 0" is taken as the bot, other numbers as the person; fix if a source numbers them the other way.
  const n = /^speaker\s*(\d+)$/.exec(s);
  if (n) return n[1] === "0" ? "assistant" : "user";
  return null;
};

/** Stored transcript to detector messages (same formats the transcript page reads), or null. */
export function toMessages(raw: unknown): Message[] | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s) return null;
    if (s.startsWith("[")) {
      try {
        return toMessages(JSON.parse(s));
      } catch {
        return null;
      }
    }
    const out: Message[] = [];
    for (const line of s.split(/\r?\n/)) {
      const m = /^\s*(Bot|Employer|Assistant|User|Speaker\s*\d+)\s*[:-]\s*(.*)$/i.exec(line);
      if (m) out.push({ role: roleOf(m[1]), content: m[2] });
      else if (line.trim() && out.length) out[out.length - 1].content += " " + line.trim();
    }
    return out.length ? out : null;
  }
  if (!Array.isArray(raw)) return null;
  const out = (raw as Record<string, unknown>[])
    .filter((t) => t && typeof t === "object")
    .map((t): Message => ({
      role: roleOf(String(t.role ?? t.speaker ?? "")),
      content: t.content ?? t.text ?? t.message ?? "",
      tool_calls: Array.isArray(t.tool_calls) ? (t.tool_calls as Message["tool_calls"]) : undefined,
      tool_call_id: t.tool_call_id,
    }));
  return out.length ? out : null;
}

export const botOf = (r: Pick<DoctorCallRow, "program" | "city_campaign" | "language">) =>
  [r.program.toUpperCase(), r.city_campaign || "No city", r.language || "No language"].join(" · ");

const MAX_EXAMPLES = 5;

/** Findings of every call, grouped into issues (most calls first) and per-bot counts. */
export function summarise(rows: DoctorCallRow[]): DoctorSummary {
  type Acc = { snippet: string; calls: number; examples: DoctorIssue["examples"]; bots: Map<string, number>; days: Map<string, number> };
  const acc = new Map<string, Acc>();
  const bots = new Map<string, DoctorBot>();
  let read = 0;
  let withIssue = 0;
  for (const r of rows) {
    const messages = toMessages(transcriptOf(r.data));
    if (!messages) continue;
    read++;
    const bot = botOf(r);
    const b = bots.get(bot) ?? { bot, read: 0, withIssue: 0 };
    b.read++;
    bots.set(bot, b);
    // arg_value is only an input for spotting constant values across calls, not an issue by itself.
    const findings = detect(messages, { language: r.language, outputs: outputsOf(r.data) }).filter((f) => f.detector !== "arg_value");
    if (findings.length) {
      withIssue++;
      b.withIssue++;
    }
    for (const f of findings) {
      // Snippets are transcript text: phone numbers are masked before they reach the browser.
      const snippet = maskPhonesInText(f.snippet);
      const a = acc.get(f.signature) ?? { snippet, calls: 0, examples: [] as DoctorIssue["examples"], bots: new Map<string, number>(), days: new Map<string, number>() };
      a.calls++;
      if (a.examples.length < MAX_EXAMPLES) a.examples.push({ callId: r.call_id, program: r.program, snippet });
      a.bots.set(bot, (a.bots.get(bot) ?? 0) + 1);
      const day = r.campaign_date?.slice(0, 10);
      if (day) a.days.set(day, (a.days.get(day) ?? 0) + 1);
      acc.set(f.signature, a);
    }
  }
  const issues = [...acc].map(([signature, a]): DoctorIssue => {
    const text = describe(signature, a.snippet, read ? a.calls / read : 0);
    return {
      id: issueId(signature),
      signature,
      ...text,
      category: CATEGORY[familyOf(signature)] ?? "Other",
      priority: priorityOf(signature, a.calls, read),
      calls: a.calls,
      of: read,
      examples: a.examples,
      bots: [...a.bots].map(([bot, calls]) => ({ bot, calls })).sort((x, y) => y.calls - x.calls),
      days: [...a.days].map(([day, calls]) => ({ day, calls })).sort((x, y) => x.day.localeCompare(y.day)),
    };
  });
  const rank: Record<Priority, number> = { High: 0, Mid: 1, Low: 2 };
  issues.sort((x, y) => rank[x.priority] - rank[y.priority] || y.calls - x.calls);
  return {
    fetched: rows.length,
    read,
    withIssue,
    issues,
    bots: [...bots.values()].sort((x, y) => y.read - x.read),
  };
}

