// /bot-doctor's URL state, checked: tab, period, the bot in view, the campaign of the report, the
// open issue and the Issues filters. Defaults (Issues, 7 days, any priority, all but Expected,
// rules and patterns) stay out of the URL. Pure.
import type { Kind, Priority } from "./issues";
import type { IssueStatus } from "./trends";

export type DoctorTab = "issues" | "bots" | "report";
export const PRIORITIES: Priority[] = ["High", "Mid", "Low"];
export const STATUSES: IssueStatus[] = [
  "New",
  "Raised",
  "Fix shipped",
  "Clear",
  "Fail",
  "Closed",
  "Expected",
];
export const KINDS: Kind[] = ["Rule", "Pattern"];

export type DoctorSearch = {
  tab?: "bots" | "report";
  days?: 1 | 30;
  bot?: string;
  batch?: string;
  issue?: string;
  priority?: Priority;
  /** One status, or "all" (absent = all but Expected). */
  status?: IssueStatus | "all";
  kind?: Kind;
};

export type OnSearch = (s: Partial<DoctorSearch>) => void;

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined =>
  list.find((x) => x === v);

export function parseDoctorSearch(s: Record<string, unknown>): DoctorSearch {
  const days = Number(s.days);
  // A numeric id in a hand-typed URL arrives as a number.
  const batch = typeof s.batch === "number" ? String(s.batch) : s.batch;
  return {
    tab: s.tab === "bots" || s.tab === "report" ? s.tab : undefined,
    days: days === 1 || days === 30 ? days : undefined,
    bot: typeof s.bot === "string" && s.bot.length <= 80 ? s.bot : undefined,
    batch: typeof batch === "string" && /^[\w-]{1,64}$/.test(batch) ? batch : undefined,
    issue:
      typeof s.issue === "string" && /^[A-Z]-[0-9A-Z]{3}(-\d{1,2})?$/.test(s.issue)
        ? s.issue
        : undefined,
    priority: oneOf(PRIORITIES, s.priority),
    status: oneOf<IssueStatus | "all">(["all", ...STATUSES], s.status),
    kind: oneOf(KINDS, s.kind),
  };
}
