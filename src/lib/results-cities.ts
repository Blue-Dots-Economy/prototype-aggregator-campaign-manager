export type ResultsCity = "gzb" | "hubli";
export const CITY_LABELS: Record<ResultsCity, string> = { gzb: "Ghaziabad", hubli: "Hubli-Dharwad" };
// Compatibility only: a registered agent's language always takes precedence.
export const FALLBACK_CITY_IDS: Record<ResultsCity, readonly string[]> = {
  gzb: ["140d13ca-c80f-47c4-9454-5edb3fd38c96", "115b38a5-42ef-4082-be69-84a871bb226a", "904f333f-1919-4523-a51d-b22ba382dd22", "cf39a59a-3b24-4842-ba03-4248ec245aa1", "fabda71d-af75-4ddd-8cf1-fa35c827f753"],
  hubli: ["bd4dfd44-a0c5-4d37-9b49-f8c186c901c1", "33037201-78ce-405d-b509-a3b6934e20f1", "dfeda883-3d2d-4a74-a0b5-1a47fdde2282", "847a85e2-c5c8-4727-9918-f1db9efad05d"],
};
export function agentCity(agent: { agent_id: string; name?: string | null; language?: string | null }): ResultsCity | null {
  const words = `${agent.language ?? ""} ${agent.name ?? ""}`.toLowerCase();
  if (/kannada|ಕನ್ನಡ/.test(words)) return "hubli";
  if (/hindi|हिन्दी|हिंदी/.test(words)) return "gzb";
  // An explicitly different language must not inherit a legacy city.
  if (agent.language?.trim() || /english|tamil|telugu|marathi|bengali|malayalam|gujarati|punjabi|odia|urdu/.test(words)) return null;
  for (const city of ["gzb", "hubli"] as const) if (FALLBACK_CITY_IDS[city].includes(agent.agent_id)) return city;
  return null;
}
