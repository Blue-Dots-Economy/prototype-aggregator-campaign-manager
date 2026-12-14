export interface SplitRule {
  key: string;
  people: number;
}

export function peopleFor(lines: number, avgMin = 2): number {
  if (lines <= 0 || avgMin <= 0) return 0;
  return Math.max(0, Math.floor(lines * 240 / (avgMin * 1.5)));
}

export function capLines(share: number, people: number): number {
  if (share <= 0 || people <= 0) return 0;
  return Math.max(0, Math.min(Math.floor(share), Math.ceil(people / 8), Math.floor(people)));
}

/** One line each first, then the rule furthest below its proportional share; unused capacity passes on. */
export function split(rules: SplitRule[], lines: number): Record<string, number> {
  const available = Math.max(0, Math.floor(lines));
  const ordered = rules.map((rule, index) => ({ ...rule, index, capacity: capLines(Number.MAX_SAFE_INTEGER, rule.people) }))
    .filter((rule) => rule.people > 0 && rule.capacity > 0);
  const assigned = new Map<string, number>(ordered.map((rule) => [rule.key, 0]));
  let remaining = Math.min(available, ordered.reduce((sum, rule) => sum + rule.capacity, 0));
  const largest = [...ordered].sort((a, b) => b.people - a.people || a.index - b.index);
  for (const rule of largest) {
    if (!remaining) break;
    assigned.set(rule.key, 1);
    remaining -= 1;
  }
  const totalPeople = ordered.reduce((sum, rule) => sum + rule.people, 0);
  const target = available;
  while (remaining > 0) {
    const candidates = ordered.filter((rule) => (assigned.get(rule.key) ?? 0) < rule.capacity);
    if (!candidates.length) break;
    candidates.sort((a, b) => {
      const deficitA = a.people / totalPeople * target - (assigned.get(a.key) ?? 0);
      const deficitB = b.people / totalPeople * target - (assigned.get(b.key) ?? 0);
      return deficitB - deficitA || a.index - b.index;
    });
    const next = candidates[0]!;
    assigned.set(next.key, (assigned.get(next.key) ?? 0) + 1);
    remaining -= 1;
  }
  return Object.fromEntries(rules.map((rule) => [rule.key, assigned.get(rule.key) ?? 0]));
}

export function assertBuildWindow(today: string, now = new Date()): void {
  const cutoff = new Date(`${today}T16:45:00+05:30`);
  if (now.getTime() > cutoff.getTime()) throw new Error("Autopilot builds close at 16:45 IST.");
}

export const STATUS_ORDER: Record<string, number> = { callback: 0, try_again: 1, new: 2, due: 3 };
