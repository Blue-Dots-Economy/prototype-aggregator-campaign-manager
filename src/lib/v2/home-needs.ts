// Home's ranked "Needs you" list: what to look at first, one action each.
import { stageOfRaya, needsAttention } from "@/lib/campaign-deep";

export type Need = { id: string; rank: number; title: string; detail: string; to: string; search?: Record<string, string>; action: string };

type Input = {
  now: number;
  sync: {
    lastSuccess: string | null;
    agents: { agent_id: string; name: string; active: boolean; raya_total: number | null }[];
    sheets: { program: string; last_synced_at: string | null; status: string }[];
  } | null;
  batches: { batchId: string; batchName: string; agentName: string; status: string; startedAt: string | null; createdAt: string | null }[];
  issues: { agent: string; priority: string; open: string; status: string }[];
};

const RUNNING = new Set(["running", "in_progress", "in progress", "processing", "active", "live", "started"]);
const HOUR = 3_600_000;
const RAYA_STALE_H = 1; // the Raya sync runs every 15 min
const SHEET_STALE_H = 26; // sheets sync daily
const STALLED_H = 12;
const hoursSince = (at: string | null, now: number) => (at ? Math.floor((now - Date.parse(at)) / HOUR) : null);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function rankNeeds({ now, sync, batches, issues }: Input): Need[] {
  const out: Need[] = [];
  if (sync) {
    const age = hoursSince(sync.lastSuccess, now);
    if (age === null || age >= RAYA_STALE_H)
      out.push({ id: "raya-stale", rank: 1, title: age === null ? "Raya calls have never synced" : `Raya calls last synced ${age} h ago`, detail: "Call numbers on every page are behind until the sync runs.", to: "/data", action: "Open Data & sync" });
    const empty = sync.agents.filter((a) => a.active && a.raya_total === 0);
    if (empty.length)
      out.push({ id: "raya-empty", rank: 1, title: `Raya returns no calls for ${plural(empty.length, "bot")}`, detail: empty.map((a) => a.name).join(", "), to: "/data", action: "Check the bots" });
    for (const s of sync.sheets) {
      const sAge = hoursSince(s.last_synced_at, now);
      if (s.status === "error" || sAge === null || sAge >= SHEET_STALE_H)
        out.push({ id: `sheet-${s.program}`, rank: 3, title: `${s.program.toUpperCase()} sheet ${sAge === null ? "never synced" : `last synced ${sAge} h ago`}`, detail: s.status === "error" ? "The last sync failed." : "Campaign sheet numbers are old.", to: "/data", action: "Open Data & sync" });
    }
  }
  for (const b of batches) {
    const stage = stageOfRaya(b.status);
    const base = { to: "/campaigns", action: "Open Campaigns", detail: b.agentName };
    if (stage === "failed") out.push({ ...base, id: `batch-${b.batchId}`, rank: 2, title: `Batch ${b.batchName} failed` });
    else if (RUNNING.has(b.status)) {
      const age = hoursSince(b.startedAt ?? b.createdAt, now);
      if (age !== null && age >= STALLED_H) out.push({ ...base, id: `batch-${b.batchId}`, rank: 2.1, title: `Batch ${b.batchName} running for ${age} h, may be stalled` });
      else out.push({ ...base, id: `batch-${b.batchId}`, rank: 4, title: `Batch ${b.batchName} is running` });
    } else if (needsAttention({ status: b.status, createdAt: b.createdAt }, now))
      out.push({ ...base, id: `batch-${b.batchId}`, rank: 3, title: `Batch ${b.batchName} is ${stage === "stopped" ? "stopped" : "not started"}` });
  }
  const byAgent = new Map<string, { open: number; high: number }>();
  for (const i of issues) {
    if (i.open !== "Open" || i.status === "Expected") continue;
    const a = byAgent.get(i.agent) ?? { open: 0, high: 0 };
    a.open++; if (i.priority === "High") a.high++;
    byAgent.set(i.agent, a);
  }
  for (const [agent, a] of byAgent)
    out.push({ id: `issues-${agent}`, rank: a.high ? 2.2 : 3.1, title: `${plural(a.open, "open Bot Doctor issue")} for ${agent}${a.high ? `, ${a.high} High` : ""}`, detail: "Fixed-rule findings from the last 7 days.", to: "/bot-doctor", search: { bot: agent }, action: "Open Bot Doctor" });
  return out.sort((x, y) => x.rank - y.rank);
}
