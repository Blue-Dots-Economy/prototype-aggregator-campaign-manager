// Transcript turns for the pilot Call Checker, with a start time when the source has one,
// so a turn can jump the audio and the playing turn can be highlighted.
export type Turn = { speaker: "Bot" | "Person"; text: string; start?: number };

function isContext(s: string): boolean {
  if (s.includes("[CALL CONTEXT]") || s.includes("${recommendations}") || s.includes("${college_name}") || s.includes("${contact_name}")) return true;
  return s.includes("CURRENT_DATE =") && s.includes("CURRENT_YEAR =");
}

function speaker(s: string): Turn["speaker"] {
  const x = s.toLowerCase();
  return x.includes("bot") || x.includes("assistant") || x.includes("speaker 1") || x === "1" ? "Bot" : "Person";
}

function seconds(v: unknown): number | undefined {
  if (typeof v === "number" && isFinite(v) && v >= 0) return v;
  if (typeof v !== "string") return undefined;
  const parts = v.trim().split(":").map(Number);
  if (parts.length === 0 || parts.length > 3 || parts.some((p) => !isFinite(p))) return undefined;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

export function parseTurns(raw: unknown): Turn[] {
  if (!raw) return [];
  if (typeof raw === "string") {
    const s = raw.trim();
    if (s.startsWith("[")) {
      try { return parseTurns(JSON.parse(s)); } catch { return []; }
    }
    const turns: Turn[] = [];
    for (const line of s.split(/\r?\n/)) {
      const m = line.match(/^\s*(Bot|Employer|Assistant|User|Speaker\s*\d+)\s*[:-]\s*(.*)$/i);
      if (m) turns.push({ speaker: speaker(m[1]), text: m[2] });
      else if (line.trim() && turns.length) turns[turns.length - 1].text += " " + line.trim();
    }
    return turns.filter((t) => !isContext(t.text));
  }
  if (!Array.isArray(raw)) return [];
  return (raw as Record<string, unknown>[]).flatMap((t) => {
    const text = String(t.content ?? t.text ?? t.message ?? "");
    if (isContext(text)) return [];
    const start = seconds(t.start ?? t.start_time ?? t.timestamp ?? t.time);
    const turn: Turn = { speaker: speaker(String(t.speaker ?? t.role ?? "")), text };
    return [start === undefined ? turn : { ...turn, start }];
  });
}

/** Index of the turn playing at `time` seconds, or -1 when no timed turn has started. */
export function activeTurn(turns: Turn[], time: number): number {
  let hit = -1;
  turns.forEach((t, i) => { if (t.start !== undefined && t.start <= time) hit = i; });
  return hit;
}
