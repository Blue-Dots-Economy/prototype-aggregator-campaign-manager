// Call transcript parsing shared by the review page and the pilot call drawer.
export type Turn = { speaker: string; content: string; no_audio?: boolean };

export function normaliseTranscript(raw: unknown): Turn[] {
  if (!raw) return [];
  if (typeof raw === "string") {
    const s = raw.trim();
    if (s.startsWith("[")) { try { return normaliseTranscript(JSON.parse(s)); } catch { return []; } }
    const turns: Turn[] = [];
    for (const line of s.split(/\r?\n/)) {
      const m = line.match(/^\s*(Bot|Employer|Assistant|User|Speaker\s*\d+)\s*[:\-]\s*(.*)$/i);
      if (m) turns.push({ speaker: m[1], content: m[2] });
      else if (line.trim() && turns.length) turns[turns.length - 1].content += " " + line.trim();
    }
    return turns.filter((t) => !isContextContent(t.content));
  }
  if (!Array.isArray(raw)) return [];
  return (raw as Record<string, unknown>[])
    .map((t) => ({
      speaker: String(t.speaker ?? t.role ?? ""),
      content: String(t.content ?? t.text ?? t.message ?? ""),
      no_audio: t.no_audio === true || /no audio/i.test(String(t.content ?? "")),
    }))
    .filter((t) => !isContextContent(t.content));
}

export function isContextContent(s: string): boolean {
  if (!s) return false;
  if (s.includes("[CALL CONTEXT]")) return true;
  if (s.includes("${recommendations}")) return true;
  if (s.includes("${college_name}")) return true;
  if (s.includes("${contact_name}")) return true;
  return s.includes("CURRENT_DATE =") && s.includes("CURRENT_YEAR =");
}


