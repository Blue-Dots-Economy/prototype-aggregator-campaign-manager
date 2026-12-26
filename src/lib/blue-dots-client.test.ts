import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.create }));
import { blueDotsClient } from "./blue-dots-auth.server";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEW_SUPABASE_URL", "https://up.example");
  vi.stubEnv("NEW_SUPABASE_SERVICE_ROLE_KEY", "up-test-key");
  vi.stubEnv("GZB_SUPABASE_URL", "");
  vi.stubEnv("GZB_SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("KA_SUPABASE_URL", "https://ka.example");
  vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", "ka-test-key");
});

describe("Blue Dots source selection", () => {
  it("uses the KA source only for the KA instance", () => {
    blueDotsClient("UP");
    blueDotsClient("KA");
    expect(mocks.create.mock.calls.map((call) => call[0])).toEqual(["https://up.example", "https://ka.example"]);
  });
  it("never pairs the KA url with the UP key", () => {
    vi.stubEnv("KA_SUPABASE_SERVICE_ROLE_KEY", "");
    blueDotsClient("KA");
    expect(mocks.create.mock.calls[0].slice(0, 2)).toEqual(["https://up.example", "up-test-key"]);
  });
});
