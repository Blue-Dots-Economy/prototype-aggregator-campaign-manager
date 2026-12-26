import { blueDotsClient } from "./blue-dots-auth.server";
import { rollupFromCounts, resolveAggregator, type ArmCounts, type DistrictRollup, type RollupMember } from "./rollup.model";
export type { DistrictRollup, RollupOrg, RollupCoordinator, RollupMember, RollupStats, Lifecycle } from "./rollup.model";

type RollupArgs = { p_instance: string; p_from?: string | null; p_to?: string | null; p_source?: string | null };

/** All rows of get_bluedot_rollup. PostgREST caps an RPC result at 1,000 rows, so page it in a stable
 *  (org_id, coordinator_org_id) order until a short page. Returns the first error unchanged, like a single call. */
export async function rpcRollupRows(db: ReturnType<typeof blueDotsClient>, args: RollupArgs): Promise<{ data: ArmCounts[] | null; error: { message: string } | null }> {
  const rows: ArmCounts[] = [];
  // 200 pages = 200,000 rows: a stop if a server ever ignores .range().
  for (let from = 0; from < 200_000; from += 1000) {
    const { data, error } = await db.rpc("get_bluedot_rollup", args).order("org_id").order("coordinator_org_id").range(from, from + 999);
    if (error) return { data: null, error };
    const page = (data ?? []) as ArmCounts[];
    rows.push(...page);
    if (page.length < 1000) return { data: rows, error: null };
  }
  return { data: rows, error: null };
}

/** Newest updated_at across all arms, so "Data till" does not depend on row order. */
export function latestUpdatedAt(rows: { updated_at?: string | null }[]): string | null {
  let max: string | null = null;
  for (const r of rows) if (r.updated_at && (!max || Date.parse(r.updated_at) > Date.parse(max))) max = r.updated_at;
  return max;
}

async function readRollup(instance: string, from?: string | null, to?: string | null, source?: string | null) {
  const { data, error } = await rpcRollupRows(blueDotsClient(instance), { p_instance: instance, p_from: from ?? null, p_to: to ?? null, p_source: source ?? null });
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Verify combined owner/admin scopes against the same hierarchy used for display. */
export async function assertCoordinatorInAggregator(instance: string, aggregatorId: string, coordinatorId: string): Promise<string> {
  const all = rollupFromCounts(await readRollup(instance));
  const org = resolveAggregator(all, aggregatorId).find(o => o.coordinators.some(c => c.id === coordinatorId));
  if (!org) throw new Error("Unauthorized coordinator scope");
  return org.id;
}

export async function loadDistrictRollup(instance: string, aggregatorId?: string | null, offset = 0, coordinatorId?: string | null, from?: string | null, to?: string | null, source?: string | null, areaCoords?: string[] | null): Promise<DistrictRollup> {
  const allRows = await readRollup(instance, from, to, source);
  // An area-limited login keeps only its coordinators' arms, so organisation totals add up its own arms only.
  const area = areaCoords ? new Set(areaCoords) : null;
  const rows = area ? allRows.filter(r => area.has(r.coordinator_org_id)) : allRows;
  const updatedAt = latestUpdatedAt(allRows);
  if (!updatedAt) return { available: false };
  const all = rollupFromCounts(rows);
  const scoped = aggregatorId ? resolveAggregator(all, aggregatorId) : all;
  if (coordinatorId) {
    const org = scoped.find(o => o.coordinators.some(c => c.id === coordinatorId));
    const coord = org?.coordinators.find(c => c.id === coordinatorId);
    return { available: true, instance, updatedAt, orgs: org && coord ? [{ ...org, seekers: coord.seekers, providers: coord.providers, livePostings: coord.livePostings, members: [], coordinators: [coord] }] : [], nextOffset: null };
  }
  // Bound every server response, including all registered arms of one organisation.
  const orgs = scoped.slice(offset, offset + 100);
  return { available: true, instance, updatedAt, orgs, nextOffset: offset + orgs.length < scoped.length ? offset + orgs.length : null };
}

export async function loadArmMembers(input: { instance: string; aggregatorId?: string | null; coordinatorId?: string | null; kind: string }): Promise<RollupMember[]> {
  const aggregatorId = input.aggregatorId && input.coordinatorId
    ? await assertCoordinatorInAggregator(input.instance, input.aggregatorId, input.coordinatorId)
    : input.aggregatorId ?? null;
  const client = blueDotsClient(input.instance);
  const args = { p_instance: input.instance, p_org_id: aggregatorId, p_coordinator_id: input.coordinatorId ?? null, p_kind: input.kind };
  const data: Array<{ id: string; joined: string; kind: "seeker" | "provider"; applications: number; live_postings: number; lifecycle: RollupMember["lifecycle"] }> = [];
  // PostgREST caps the RPC result at 1,000 rows: page it with a stable (kind, id) order until an empty page.
  for (let from = 0; ; ) {
    const { data: page, error } = await client.rpc("get_bluedot_members", args).order("kind").order("id").range(from, from + 999);
    if (error) throw new Error("Couldn't load participants");
    if (!page || page.length === 0) break;
    data.push(...page);
    from += page.length;
  }
  return data.map((m) => ({ id: m.id, joined: m.joined, kind: m.kind, applications: Number(m.applications), livePostings: Number(m.live_postings), lifecycle: m.lifecycle }));
}
