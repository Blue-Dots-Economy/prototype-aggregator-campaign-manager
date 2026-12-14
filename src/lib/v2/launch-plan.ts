// Pure helpers for the pilot Campaign Launcher: IST window presets, batch split, retries timeline, safety checklist.

export const IST_PRESETS = [
  { id: "morning", label: "Morning", start: "10:00", end: "13:00" },
  { id: "afternoon", label: "Afternoon", start: "14:00", end: "18:00" },
  { id: "evening", label: "Evening", start: "18:00", end: "21:00" },
] as const;

export const BATCH_SIZES = [100, 200, 300] as const;

export function splitIntoBatches<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

export function batchNames(base: string, count: number): string[] {
  if (count <= 1) return [base];
  return Array.from({ length: count }, (_, i) => `${base}_B${i + 1}of${count}`);
}

// Times below are IST wall-clock held as UTC milliseconds, so getUTC* reads the IST clock.
const IST_MS = 330 * 60_000;
const DAY = 86_400_000;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const weekday = (wall: number) => ((new Date(wall).getUTCDay() + 6) % 7) + 1; // 1 = Mon

interface Window { days: number[]; startTime: string; endTime: string }

/** The first IST wall time at or after `wall` that is inside a calling window, or null within 14 days. */
function nextInWindow(s: Window, wall: number): number | null {
  const start = minutesOf(s.startTime), end = minutesOf(s.endTime);
  const midnight = wall - (wall % DAY);
  for (let d = 0; d <= 14; d++) {
    const day = midnight + d * DAY;
    if (!s.days.includes(weekday(day))) continue;
    const open = day + start * 60_000, close = day + end * 60_000;
    if (wall < open) return open;
    if (wall < close) return wall;
  }
  return null;
}

/**
 * When each attempt should happen: attempt 1 at the first open window, then every `retryAfterHrs`.
 * Assumes Raya holds a retry that falls outside the window until the next window opens.
 * Returned `at` values are real UTC milliseconds.
 */
export function retryTimeline(s: Window, maxRetries: number, retryAfterHrs: number, now: Date): { attempt: number; at: number }[] {
  const out: { attempt: number; at: number }[] = [];
  let wall = nextInWindow(s, now.getTime() + IST_MS);
  for (let attempt = 1; wall !== null && attempt <= maxRetries + 1; attempt++) {
    out.push({ attempt, at: wall - IST_MS });
    wall = nextInWindow(s, wall + retryAfterHrs * 3_600_000);
  }
  return out;
}

export function formatIst(at: number): string {
  const d = new Date(at + IST_MS);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()];
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${wd} ${d.getUTCDate()} ${mon}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} IST`;
}

export interface ChecklistInput {
  source: "upload" | "pick" | "cohort";
  calledBeforeCount: number;
  calledBeforeError: string | null;
  leaveOutRepeats: boolean;
  wrongLanguage: boolean;
  /** Shown when the language could not be checked, e.g. a pick across all regions. */
  languageNote: string | null;
  invalidRows: number;
  repeatsLeftOut: number;
  missingCols: number;
  proceedInvalid: boolean;
  lines: number;
  batches: number;
  available: number | null;
  usageUnknown: boolean;
  cap: number;
  startTime: string;
  endTime: string;
  days: number[];
  windowEnded: boolean;
}

export interface CheckItem { id: "repeats" | "language" | "removed" | "lines" | "start"; label: string; ok: boolean; detail: string }

export function evaluateChecklist(i: ChecklistInput): CheckItem[] {
  const upload = i.source === "upload";
  const repeatsOk = !upload || (!i.calledBeforeError && (i.calledBeforeCount === 0 || i.leaveOutRepeats));
  const needed = i.lines * i.batches;
  const linesOk = !i.usageUnknown && i.available !== null && needed <= i.available;
  const startOk = !i.windowEnded && i.days.length > 0 && i.startTime < i.endTime;
  const removedOk = !upload || (i.missingCols === 0 && (i.invalidRows === 0 || i.proceedInvalid));
  return [
    {
      id: "repeats", label: "No one is called twice", ok: repeatsOk,
      detail: !upload ? "Master pick applies its own rest days."
        : i.calledBeforeError ? `Earlier calls could not be checked: ${i.calledBeforeError}`
        : i.calledBeforeCount === 0 ? "No one in the list was called in the last 7 days."
        : i.leaveOutRepeats ? `${i.calledBeforeCount} called in the last 7 days are left out.`
        : `${i.calledBeforeCount} were called in the last 7 days and are still in the list.`,
    },
    {
      id: "language", label: "Bot speaks the audience's language", ok: !i.wrongLanguage,
      detail: i.wrongLanguage ? "The bot's language does not match the audience's city." : i.languageNote ?? "Bot and audience match.",
    },
    {
      id: "removed", label: "Removed rows are understood", ok: removedOk,
      detail: !upload ? "No file rows to remove."
        : i.missingCols > 0 ? "The file is missing required columns."
        : `${i.invalidRows} invalid and ${i.repeatsLeftOut} repeat rows removed${i.invalidRows > 0 && !i.proceedInvalid ? "; accept the invalid rows on the Audience step" : ""}.`,
    },
    {
      id: "lines", label: "Enough free lines", ok: linesOk,
      detail: i.usageUnknown || i.available === null ? "Line use could not be read from Raya. Refresh it before launching."
        : `${needed} needed (${i.lines} x ${i.batches} batch${i.batches === 1 ? "" : "es"}), ${i.available} of ${i.cap} free.`,
    },
    {
      id: "start", label: "Start time is valid", ok: startOk,
      detail: i.windowEnded ? "Today's calling window has ended. Pick a new time."
        : i.days.length === 0 ? "No day picked."
        : i.startTime >= i.endTime ? "The end time is not after the start time."
        : `${i.startTime} to ${i.endTime} IST.`,
    },
  ];
}
