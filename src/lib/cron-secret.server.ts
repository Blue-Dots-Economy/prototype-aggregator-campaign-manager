import { timingSafeEqual } from "node:crypto";

/** Reject unequal lengths before comparing secret bytes in constant time. */
export function matchesCronSecret(actual: string | null, expected: string): boolean {
  const a = Buffer.from(actual ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function snapshotSecretRejection(request: Request): Response | null {
  const secret = process.env["SYNC_CRON_SECRET"];
  if (!secret) return Response.json({ ok: false, error: "Snapshot sync is not configured" }, { status: 503 });
  return matchesCronSecret(request.headers.get("x-sync-secret"), secret) ? null
    : Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
}
