import { afterEach, expect, it, vi } from "vitest";
import { matchesCronSecret, snapshotSecretRejection } from "./cron-secret.server";
afterEach(() => vi.unstubAllEnvs());
it("snapshot cron fails closed when the secret is absent", () => {
  vi.stubEnv("SYNC_CRON_SECRET", "");
  expect(snapshotSecretRejection(new Request("https://example.invalid"))?.status).toBe(503);
});
it("snapshot cron rejects missing, same-length incorrect, and shorter secrets", () => {
  vi.stubEnv("SYNC_CRON_SECRET", "expected");
  for (const actual of ["", "expectee", "short"]) expect(snapshotSecretRejection(new Request("https://example.invalid", { headers: { "x-sync-secret": actual } }))?.status).toBe(401);
  expect(snapshotSecretRejection(new Request("https://example.invalid", { headers: { "x-sync-secret": "expected" } }))).toBeNull();
});
it("compares UTF-8 bytes and lengths", () => {
  expect(matchesCronSecret("abcd", "abce")).toBe(false);
  expect(matchesCronSecret("a", "abcd")).toBe(false);
  expect(matchesCronSecret(null, "secret")).toBe(false);
  expect(matchesCronSecret("secret", "secret")).toBe(true);
});
