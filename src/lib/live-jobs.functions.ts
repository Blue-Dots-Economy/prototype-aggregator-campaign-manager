import { createServerFn } from "@tanstack/react-start";

export type LiveJobState = { state: string; total: number; open: number; today: number; lastPostedAt: string | null };
export type LiveJobsResult =
  | { ok: true; states: LiveJobState[]; checkedAt: string }
  | { ok: false; error: string };

// shortcut: public by owner decision — returns aggregate job counts only (no names, contacts or IDs).
let cache: { at: number; promise: Promise<LiveJobsResult> } | null = null;

async function read(): Promise<LiveJobsResult> {
  const { countLiveJobs } = await import("./ecosystem.bluedot.server");
  try {
    const states = await countLiveJobs(["UP", "KA"]);
    if (!states) return { ok: false, error: "The jobs database is not connected yet." };
    return { ok: true, states, checkedAt: new Date().toISOString() };
  } catch (e) {
    console.error("[live-jobs] count failed", e);
    return { ok: false, error: "Could not read job counts right now." };
  }
}

export const getLiveJobCounts = createServerFn({ method: "POST" }).handler(async () => {
  const now = Date.now();
  if (!cache || now - cache.at > 5000) cache = { at: now, promise: read() };
  return cache.promise;
});
