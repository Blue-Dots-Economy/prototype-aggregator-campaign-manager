import type { SupabaseClient } from "@supabase/supabase-js";
import { isRetiredAgent } from "./bots";
import { cached, periodIssues, type Issue } from "./issues.server";
import { OUTCOME_TEXT, type Outcome } from "./outcome";
import { openHigh } from "./report";

export type Goal = { value: number; good: boolean };
export type DoctorGoals = { applications: Goal; silence: Goal; unreachable: Goal; campaignDays: Goal };
export type BotOutcome = { outcome: Outcome; text: string; n: number; share: number; examples: string[] };
export type BotReport = {
  agent: string; program: "kkb" | "dkb"; answered: number; known: number;
  outcomes: BotOutcome[]; result: { label: string; n: number; of: number };
  noWords: number; openHigh: number; changes: number;
};
export type CampaignListItem = { batchId: string; name: string | null; day: string; agent: string; finished: boolean };
export type CampaignSummary = {
  batchId: string; name: string | null; day: string; agent: string; where: string | null;
  people: number; reached: number; stayed: number; recorded: number;
  results: { label: string; n: number }[];
};

async function rpc<T>(client: SupabaseClient, name: string, params: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await client.rpc(name, params);
  if (error) throw new Error(error.message);
  return data as T;
}

export async function knownBots(client: SupabaseClient): Promise<string[]> {
  const rows = await rpc<{ agent: string }[]>(client, "bot_doctor_bots");
  return rows.map((r) => r.agent).filter((name) => !isRetiredAgent(name));
}

async function botPrograms(client: SupabaseClient) {
  const { data, error } = await client.from("program_agents").select("name,program")
    .in("program", ["kkb", "dkb"]).limit(200);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((r) => [String(r.name), r.program as "kkb" | "dkb"]));
}

async function computeDoctor(client: SupabaseClient, today: string, days: number) {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const [goals, outcomeRows, issues, bots, programs] = await Promise.all([
    rpc<DoctorGoals>(client, "bot_doctor_goals", { p_today: today }),
    rpc<any[]>(client, "bot_doctor_outcomes", { p_from: from, p_to: today }),
    periodIssues(client, today, days), knownBots(client), botPrograms(client),
  ]);
  const allowed = new Set(bots);
  const grouped = new Map<string, any[]>();
  for (const row of outcomeRows) if (allowed.has(row.agent)) {
    grouped.set(row.agent, [...(grouped.get(row.agent) ?? []), row]);
  }
  const reports: BotReport[] = [...grouped].map(([agent, rows]) => {
    const first = rows[0];
    const useEngaged = programs.get(agent) === "dkb" && Number(first.result_of) === 0;
    const noWords = rows.find((r) => r.outcome === "no_words");
    return {
      agent, program: programs.get(agent) ?? "kkb", answered: Number(first.answered), known: Number(first.known),
      outcomes: rows.map((r) => ({ outcome: r.outcome, text: OUTCOME_TEXT[r.outcome as Outcome] ?? r.outcome,
        n: Number(r.n), share: Number(r.share), examples: r.examples ?? [] })),
      result: { label: useEngaged ? "Engaged" : "Applied", n: Number(useEngaged ? first.engaged_n : first.result_n),
        of: Number(useEngaged ? first.engaged_of : first.result_of) },
      noWords: Number(noWords?.share ?? 0),
      openHigh: openHigh(issues, agent),
      changes: issues.filter((i) => i.agent === agent && (i.signature.startsWith("shift:") || ["Jumped", "Dropped"].includes(i.change))).length,
    };
  }).sort((a, b) => b.openHigh - a.openHigh || b.answered - a.answered || a.agent.localeCompare(b.agent));
  return { goals, bots: reports, days };
}

export async function doctorPage(client: SupabaseClient, today: string, days: number) {
  return await cached(client, `doctor-${today}-${days}`, () => computeDoctor(client, today, days));
}

export async function campaignReport(client: SupabaseClient, batchId?: string) {
  const rows = await rpc<any[]>(client, "bot_doctor_campaigns", { p_limit: 60 });
  const campaigns: CampaignListItem[] = rows.map((r) => ({
    batchId: String(r.batch_id), name: r.name, day: String(r.day), agent: String(r.agent), finished: !!r.finished,
  }));
  const selected = batchId ?? campaigns[0]?.batchId;
  if (!selected) return { campaigns, batchId: null, summary: null };
  const raw = await rpc<any>(client, "bot_doctor_campaign_summary", { p_batch: selected });
  const name = raw?.name ?? campaigns.find((c) => c.batchId === selected)?.name ?? null;
  const summary: CampaignSummary = {
    batchId: selected, name, day: raw?.day ?? "", agent: raw?.agent ?? "",
    where: /gzb|ghaziabad/i.test(name ?? "") ? "Ghaziabad" : /hubli|dharwad/i.test(name ?? "") ? "Hubli-Dharwad" : null,
    people: Number(raw?.people ?? 0), reached: Number(raw?.reached ?? 0), stayed: Number(raw?.stayed ?? 0),
    recorded: Number(raw?.recorded ?? 0), results: raw?.results ?? [],
  };
  return { campaigns, batchId: selected, summary };
}

export function issueChangeRows(issues: Issue[], agent: string) {
  return issues.filter((i) => i.agent === agent && (i.signature.startsWith("shift:") || ["Jumped", "Dropped"].includes(i.change)));
}
