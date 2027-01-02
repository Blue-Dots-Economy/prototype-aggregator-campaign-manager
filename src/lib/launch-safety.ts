import { botLanguage } from "./bot-doctor/bots";

export type LaunchRegion = "GZB" | "KA";
export type BotLanguage = "Hindi" | "Kannada";

/** RFC 4180 CSV: quoted fields, "" escapes, CRLF, UTF-8 BOM. Blank lines are dropped. */
export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const src = text.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    // A quote opens a quoted field only at its start; inside an unquoted field (Ravi "Raju") it is a plain character.
    } else if (c === '"' && field.trim() === "") { quoted = true; field = ""; }
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); records.push(row); row = []; field = "";
    } else field += c;
  }
  row.push(field);
  records.push(row);
  const clean = records
    .map((r) => r.map((cell) => cell.trim()))
    .filter((r) => r.some((cell) => cell !== ""));
  if (!clean.length) return { headers: [], rows: [] };
  return { headers: clean[0], rows: clean.slice(1) };
}

const KA_WORDS = new Set(["ka", "kannada", "hubli", "dharwad", "karnataka"]);
const GZB_WORDS = new Set(["up", "hindi", "gzb", "ghaziabad"]);

/** Region from whole words in the file name only, so "kamla" never reads as KA. */
export function detectRegionFromFilename(name: string): LaunchRegion | null {
  const words = name.toLowerCase().split(/[^a-z]+/);
  if (words.some((w) => KA_WORDS.has(w))) return "KA";
  if (words.some((w) => GZB_WORDS.has(w))) return "GZB";
  return null;
}

export function languageOf(agentName: string): BotLanguage | null {
  const lang = botLanguage(agentName);
  return lang === "Hindi" || lang === "Kannada" ? lang : null;
}

export function languageMismatch(lang: BotLanguage | null, region: LaunchRegion | null): boolean {
  if (!lang || !region) return false;
  return (lang === "Hindi") !== (region === "GZB");
}

const STARTED = new Set(["running", "scheduled", "processing", "in_progress", "in progress", "active", "started", "live", "stopping", "completed", "finished"]);
const NOT_STARTED = new Set(["created", "draft", "new", "ready"]);
/** What a batch's Raya status says about a start whose reply was lost. Names that can mean either ("pending", "queued") stay unknown. */
export function startOutcome(status: string | null): "started" | "not_started" | "unknown" {
  if (status && STARTED.has(status)) return "started";
  return status && NOT_STARTED.has(status) ? "not_started" : "unknown";
}

export type LaunchCapacity = { ok: true } | { ok: false; reason: string };

/** Server gate: refuse a start that would push the shared Raya pool past its cap. */
export function checkLaunchCapacity(
  requested: number,
  usage: { used: number; partial: boolean },
  cap = 20,
): LaunchCapacity {
  if (!Number.isInteger(requested) || requested < 1 || requested > cap) {
    return { ok: false, reason: `Lines must be a whole number from 1 to ${cap}.` };
  }
  if (usage.partial) return { ok: false, reason: "Could not check lines in use on Raya. Try again in a minute." };
  if (usage.used + requested > cap) {
    return { ok: false, reason: `Only ${Math.max(0, cap - usage.used)} of ${cap} lines are free right now.` };
  }
  return { ok: true };
}
