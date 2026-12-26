import { beforeEach, describe, expect, it, vi } from "vitest";

const req = vi.hoisted(() => ({ current: null as Request | null }));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => req.current }));

import { rememberVerifiedEmail, upProjectEnv, usesSecondProject } from "./db.server";

const forged = (email: string) =>
  new Request("https://x.test/", { headers: { cookie: `rozgar_auth=${encodeURIComponent(JSON.stringify({ email }))}` } });

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("NEW_SUPABASE_URL", "https://new.test");
  vi.stubEnv("NEW_SUPABASE_SERVICE_ROLE_KEY", "k");
  vi.stubEnv("GZB_SUPABASE_URL", "");
  vi.stubEnv("GZB_SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("ROZGAR_CUTOVER", "");
});

describe("Supabase project choice", () => {
  it("prefers the newer UP pair and falls back to NEW_* when it is absent", () => {
    vi.stubEnv("GZB_SUPABASE_URL", "https://gzb.test");
    vi.stubEnv("GZB_SUPABASE_SERVICE_ROLE_KEY", "gzb-key");
    expect(upProjectEnv()).toEqual({ url: "https://gzb.test", key: "gzb-key" });
    vi.stubEnv("GZB_SUPABASE_URL", "");
    vi.stubEnv("GZB_SUPABASE_SERVICE_ROLE_KEY", "");
    expect(upProjectEnv()).toEqual({ url: "https://new.test", key: "k" });
  });

  it("ignores a browser-written rozgar_auth cookie naming the pilot email", () => {
    req.current = forged("vineela@bluedots.com");
    expect(usesSecondProject()).toBe(false);
  });

  it("uses the second project once the signed session verified the pilot email", () => {
    req.current = forged("someone@else.com");
    rememberVerifiedEmail("vineela@bluedots.com");
    expect(usesSecondProject()).toBe(true);
  });

  it("does not carry a verified email over to the next request", () => {
    req.current = new Request("https://x.test/a");
    rememberVerifiedEmail("vineela@bluedots.com");
    req.current = new Request("https://x.test/b");
    expect(usesSecondProject()).toBe(false);
  });

  it("stays on the current project with no request (cron paths)", () => {
    req.current = null;
    rememberVerifiedEmail("vineela@bluedots.com");
    expect(usesSecondProject()).toBe(false);
  });
});
