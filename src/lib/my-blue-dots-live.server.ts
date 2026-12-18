import { blueDotsClient, NO_MY_BLUEDOTS } from "./blue-dots-auth.server";
import { instanceOf } from "./district-instance";
import { getCookie } from "@tanstack/react-start/server";
import { jwtVerify } from "jose";
import { aggregateActions, mapLiveProfile, summarizeSeekers, type ApplyAction, type ApplyStats, type LiveProfile } from "./my-blue-dots-live.model";

// This read path authorizes the credential, not the browser's selected role or instance.
async function authorizeInstance(instance: string) {
  const token = getCookie("bd_session");
  const secret = process.env['BD_SESSION_SECRET'];
  // Keycloak coordinator logins carry cm_tokens only; this district-wide list is not open to them.
  if (!token && getCookie("cm_tokens")) throw new Error(NO_MY_BLUEDOTS);
  if (!token || !secret) throw new Error("Please sign in again to view Blue Dots.");
  const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
  if (typeof payload.email !== "string") throw new Error("Unauthorized");
  const { sbForAuth } = await import("./db.server");
  const { data: actor, error } = await sbForAuth().from("app_users").select("role,district,active").eq("email", payload.email).maybeSingle();
  if (error || !actor || !actor.active) throw new Error("Unauthorized");
  if (actor.role === "admin") return;
  if (!["user", "ecosystem", "jfc", "jfc_readonly"].includes(actor.role)) throw new Error("Unauthorized");
  const scoped = instanceOf(actor.district);
  if (!scoped || scoped !== instance) throw new Error("Unauthorized instance");
}

// One server call: page profiles and apply actions server-side (server->DB), aggregate, return once.
export async function loadLiveInstance(input: { instance: string }) {
  await authorizeInstance(input.instance);
  const sb = blueDotsClient(input.instance);
  const asOf = new Date().toISOString();
  const loadProfiles = async () => {
    const out: LiveProfile[] = [];
    let after: string | null = null;
    for (;;) {
      let q = sb.from("bluedot_seeker_profiles")
        .select("item_id,created_by,created_at,role_wanted_raw,age_masked,education_category,work_experience,is_default_geo,instance")
        .eq("instance", input.instance).order("item_id", { ascending: true }).limit(1000);
      if (after !== null) q = q.gt("item_id", after);
      const { data, error } = await q;
      if (error) throw new Error("Unable to load live Blue Dots profiles.");
      const rows = (data ?? []) as LiveProfile[];
      const last = rows.at(-1);
      if (!last) break;
      out.push(...rows);
      after = last.item_id;
    }
    return out;
  };
  // Counts are folded in page by page so the raw apply rows never sit in memory all at once.
  const loadActions = async () => {
    const out = new Map<string, ApplyStats>();
    let after: string | null = null;
    for (;;) {
      let q = sb.from("bluedot_item_actions").select("action_id,source_item_id,action_status,created_at,instance")
        .eq("instance", input.instance).eq("action_type", "apply")
        .order("action_id", { ascending: true }).limit(1000);
      if (after !== null) q = q.gt("action_id", after);
      const { data, error } = await q;
      if (error) throw new Error("Unable to load live Blue Dots applications.");
      const rows = (data ?? []) as ApplyAction[];
      const last = rows.at(-1);
      if (!last) break;
      aggregateActions(rows, out);
      after = last.action_id;
    }
    return out;
  };
  const [profiles, counts] = await Promise.all([loadProfiles(), loadActions()]);
  const now = Date.parse(asOf);
  // lastAppliedOn: the real latest apply time, so the "applied" date filter needs no day arithmetic.
  const seekers = profiles.map(p => ({ ...mapLiveProfile(p, counts, now), lastAppliedOn: counts.get(`${p.instance}:${p.item_id}`)?.latest ?? null }));
  return { seekers, summary: summarizeSeekers(seekers), asOf };
}
