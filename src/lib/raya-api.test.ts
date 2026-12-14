import { afterEach, expect, it, vi } from "vitest";
import { rayaFetch } from "./raya-api";
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it("does not sleep through a Retry-After beyond the run deadline", async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-14T12:00:00Z")); vi.stubEnv("RAYA_API_KEY", "test-key");
  const fetch = vi.fn().mockResolvedValue(new Response("{}", { status: 429, headers: { "Retry-After": "3600" } })); vi.stubGlobal("fetch", fetch);
  await expect(rayaFetch("/call", {}, { deadline: Date.now() + 25_000 })).rejects.toMatchObject({ status: 429 });
  expect(fetch).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
});
it("abort signals stop retry sleeps immediately", async () => {
  vi.useFakeTimers(); vi.stubEnv("RAYA_API_KEY", "test-key");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 429, headers: { "Retry-After": "1" } })));
  const controller = new AbortController();
  const promise = rayaFetch("/call", { signal: controller.signal }, { deadline: Date.now() + 25_000 });
  const assertion = expect(promise).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(0); controller.abort(); await assertion;
  expect(vi.getTimerCount()).toBe(0);
});

it("caps long Retry-After sleeps at twelve seconds without a run deadline", async () => {
  vi.useFakeTimers(); vi.stubEnv("RAYA_API_KEY", "test-key");
  const fetch = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 429, headers: { "Retry-After": "3600" } })).mockResolvedValueOnce(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  const promise = rayaFetch("/call");
  await vi.advanceTimersByTimeAsync(11_999); expect(fetch).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1); await expect(promise).resolves.toEqual({});
  expect(fetch).toHaveBeenCalledTimes(2);
});
