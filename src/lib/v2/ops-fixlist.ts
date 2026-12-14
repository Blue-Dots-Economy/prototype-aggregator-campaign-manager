// Bot Doctor fix list: issues grouped by bot, and the before/after of a shipped fix. Pure.
import type { Row } from "@/lib/bot-doctor/report";

const RANK = { High: 0, Mid: 1, Low: 2 } as const;
const isOpen = (status: string) => status !== "Closed" && status !== "Expected" && status !== "Clear";

export type BotGroup<T> = { bot: string; rows: T[]; openHigh: number; open: number };

/** One group per bot; bots with most open High issues first, then most open issues. */
export function groupByBot<T extends Pick<Row, "agent" | "priority" | "status">>(rows: T[]): BotGroup<T>[] {
  const byBot = new Map<string, T[]>();
  for (const row of rows) byBot.set(row.agent, [...(byBot.get(row.agent) ?? []), row]);
  return [...byBot].map(([bot, list]) => ({
    bot,
    rows: [...list].sort((a, b) => RANK[a.priority] - RANK[b.priority]),
    openHigh: list.filter((r) => r.priority === "High" && isOpen(r.status)).length,
    open: list.filter((r) => isOpen(r.status)).length,
  })).sort((a, b) => b.openHigh - a.openHigh || b.open - a.open || a.bot.localeCompare(b.bot));
}

type Counts = { calls: number; of: number };

/** Last campaign before the fix day vs the first campaign from it. Null when no fix shipped. */
export function beforeAfter(row: Pick<Row, "fixedOn" | "history">): { before: Counts | null; after: Counts | null } | null {
  if (!row.fixedOn) return null;
  const fixedOn = row.fixedOn;
  const pick = (h?: Counts) => (h ? { calls: h.calls, of: h.of } : null);
  return {
    before: pick(row.history.filter((h) => h.day < fixedOn).at(-1)),
    after: pick(row.history.find((h) => h.day >= fixedOn)),
  };
}
