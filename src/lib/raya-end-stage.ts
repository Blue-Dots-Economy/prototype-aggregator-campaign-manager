export const END_STAGES = ["voicemail", "no_words", "opening", "short_talk", "talk"] as const;
export const NO_TRANSCRIPT = "unknown";
const IVR = /voicemai|forwarded|not available|can ?not be connected|trying to reach|record your|at the tone|switched off|out of (coverage|service)|वॉइसमेल|फॉरवर्डेड|रिकॉर्ड योर|नॉट अवेलेबल|नॉट बी कनेक्टेड|ट्राइंग टू रीच|स्विच्?ड? ऑफ|उपलब्ध नहीं|ಸ್ವಿಚ್ ಆಫ್|ಲಭ್ಯವಿಲ್ಲ/i;
const HELLO = /^(hello|helo|hallo|hi|हेलो|हैलो|हलो|हेल्लो|ಹಲೋ)$/;
const words = (s: string) => s.toLowerCase().replace(/\*[^*]*\*/g, " ").replace(/[\p{P}\p{S}]/gu, " ").split(/\s+/).filter(Boolean);

type TranscriptTurn = { role?: unknown; content?: unknown; [key: string]: unknown };
export type EndStage = typeof END_STAGES[number];

// Returns null when the transcript is missing or unreadable.
export function endStage(transcript: unknown, durationS: number | null | undefined): EndStage | null {
  let parsed = transcript;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  const turns = parsed as TranscriptTurn[];
  const said = (role: string) => turns
    .filter((turn) => turn && typeof turn === "object" && turn.role === role)
    .map((turn) => String(turn.content ?? ""));
  const user = said("user");
  if (user.some((u) => IVR.test(u))) return "voicemail";
  const replies = user.filter((u) => words(u).some((word) => !HELLO.test(word)));
  if (!replies.length) return "no_words";
  const botTurns = said("assistant").filter((a) => a.trim()).length;
  if (botTurns <= 2) return "opening";
  return (durationS ?? 0) < 60 ? "short_talk" : "talk";
}

/** Preserve an existing real stage when no transcript can be read. */
export function resolveEndStage(
  transcript: unknown,
  durationS: number | null | undefined,
  startedAt: string | null,
  nowMs: number,
  currentStage?: string | null,
): EndStage | typeof NO_TRANSCRIPT | null {
  const derived = endStage(transcript, durationS);
  if (derived) return derived;
  if (currentStage && (END_STAGES.includes(currentStage as EndStage) || currentStage === NO_TRANSCRIPT)) {
    return currentStage as EndStage | typeof NO_TRANSCRIPT;
  }
  const startedMs = startedAt ? Date.parse(startedAt) : Number.NaN;
  if (Number.isFinite(startedMs) && nowMs - startedMs > 2 * 60 * 60_000) return NO_TRANSCRIPT;
  return null;
}
