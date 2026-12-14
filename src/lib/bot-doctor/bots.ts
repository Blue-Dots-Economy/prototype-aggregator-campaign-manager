export function botLanguage(agentName: string): "Kannada" | "Hindi" | "English" | null {
  if (/kannada/i.test(agentName)) return "Kannada";
  if (/hindi/i.test(agentName)) return "Hindi";
  if (/english/i.test(agentName)) return "English";
  return null;
}

export const RETIRED_AGENT_NAMES = [
  "KKB Placeholder- Hindi Signals API",
  "KKB Placeholder- Kannada Signals API",
  "TRRAIN Kannada",
] as const;

export const isRetiredAgent = (name: string) =>
  (RETIRED_AGENT_NAMES as readonly string[]).includes(name);
