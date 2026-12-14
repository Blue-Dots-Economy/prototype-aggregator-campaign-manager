// The owner's sheet, built by the platform: issue rows in the "Issues" columns (CSV), and a plain
// "What happened" text for one campaign (counts, bot names and issue titles; never people).
// Pure: the pages use it, issues.test.ts checks it.
import { fmtInt, fmtPct } from "./format";
import type { CampaignIssue, Issue } from "./issues.server";
import type { CampaignSummary } from "./doctor.server";
import type { DoctorSearch, OnSearch } from "./search";

export type Row = Issue & Partial<Pick<CampaignIssue, "verdict" | "prevCalls" | "prevOf">>;

export const rowKey = (i: Issue) => `${i.agent}|${i.signature}`;

/** The open issue lives in the URL as its ID and bot (`issue`, `bot`). */
export function urlSelection(rows: Issue[], search: DoctorSearch, onSearch: OnSearch) {
  const hit = search.issue
    ? (rows.find((i) => i.id === search.issue && (!search.bot || i.agent === search.bot)) ??
      rows.find((i) => i.id === search.issue))
    : undefined;
  return {
    selected: hit ? rowKey(hit) : null,
    onSelect: (key: string | null) => {
      const r = key ? rows.find((i) => rowKey(i) === key) : undefined;
      onSearch(r ? { issue: r.id, bot: r.agent } : { issue: undefined });
    },
  };
}

/** "When and why it failed": the campaigns it hit, the change against history, or the days seen. */
export const whenText = (i: Row) =>
  i.campaigns ||
  (i.kind === "Pattern" && i.before !== null
    ? `${fmtPct(i.before, 0)} before, ${fmtPct(i.rate, 0)} now`
    : [i.firstSeen, i.lastSeen].filter(Boolean).join(" – "));

export const examplesText = (i: Row) =>
  i.examples.map((e) => (e.at ? `${e.callId} (${e.at})` : e.callId)).join("; ");

/** The Issues sheet's columns, in its order (campaign mode adds the verdict and previous). */
export function sheetCsvRows(issues: Row[], mode: "period" | "campaign") {
  type Col = [string, (i: Row) => unknown];
  const campaign = (c: Col): Col[] => (mode === "campaign" ? [c] : []);
  const cols: Col[] = [
    ["ID", (i) => i.id],
    ["Issue", (i) => i.title],
    ["Bot", (i) => i.agent],
    ["Issue category", (i) => i.category],
    ["Priority", (i) => i.priority],
    ["What happens", (i) => i.what],
    ["Why it matters", (i) => i.why],
    ["Recommended fix", (i) => i.fix],
    ["When and why it failed", whenText],
    ["Call IDs and time in call", examplesText],
    ["Open/Closed", (i) => i.open],
    ["Fix status", (i) => i.fixStatus],
    ["Campaign after fix", (i) => i.afterFix],
    ...campaign(["Verdict vs previous campaign", (i) => i.verdict ?? ""]),
    ["Kind", (i) => i.kind],
    ["Calls", (i) => i.calls],
    ["Rate", (i) => i.rate],
    ["First seen", (i) => i.firstSeen ?? ""],
    ...campaign([
      "Previous campaign",
      (i) => (i.kind === "Rule" ? `${i.prevCalls ?? 0} of ${i.prevOf ?? 0}` : ""),
    ]),
  ];
  return { header: cols.map(([h]) => h), rows: issues.map((i) => cols.map(([, f]) => f(i))) };
}

/** Open High issues of one bot (not closed, not expected): the Bots tab starts at the most. */
export const openHigh = (issues: Issue[], agent: string) =>
  issues.filter(
    (i) =>
      i.agent === agent &&
      i.priority === "High" &&
      i.status !== "Closed" &&
      i.status !== "Expected",
  ).length;

const share = (n: number, of: number) => (of ? ` (${fmtPct(n / of, 0)})` : "");

/** "What happened" for one campaign, to paste into the sheet or a message. */
export function reportText(
  s: CampaignSummary,
  issues: Row[],
  previous: { name: string | null; batchId: string } | null,
): string {
  const lines = [
    `${s.name ?? `Campaign ${s.batchId}`}: ${s.day}, ${s.agent}${s.where ? `, ${s.where}` : ""}.`,
    `People called: ${fmtInt(s.people)}. Picked up: ${fmtInt(s.reached)}${share(s.reached, s.people)}. Stayed 90 s+: ${fmtInt(s.stayed)}${share(s.stayed, s.reached)}.`,
  ];
  if (s.results.length)
    lines.push(
      s.recorded
        ? `${s.results.map((r) => `${r.label}: ${fmtInt(r.n)}${share(r.n, s.recorded)}`).join(". ")} (of ${fmtInt(s.recorded)} answered calls the bot recorded).`
        : "Results: not reported by this bot on these calls.",
    );
  const count = (v: string) => issues.filter((i) => i.verdict === v).length;
  const verdicts = ["Fail", "New", "Clear", "Too few", "Review"]
    .map((v) => [v, count(v)] as const)
    .filter(([, n]) => n > 0)
    .map(([v, n]) => `${v} ${n}`)
    .join(", ");
  lines.push(
    issues.length
      ? `Issues${previous ? ` against the previous campaign (${previous.name ?? previous.batchId})` : ""}: ${verdicts}.`
      : "No issues found in the scanned calls.",
  );
  for (const i of issues.filter((x) => x.verdict === "Fail" || x.verdict === "New"))
    lines.push(
      `- ${i.id} ${i.title}: ${fmtInt(i.calls)} of ${fmtInt(i.of)} calls, ${i.verdict}, ${i.priority}.`,
    );
  return lines.join("\n");
}
