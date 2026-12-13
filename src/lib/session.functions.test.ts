import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ deleteCookie: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ handler: (fn: unknown) => fn }) }));
vi.mock("@tanstack/react-start/server", () => ({ deleteCookie: mocks.deleteCookie }));

import { endSession } from "./session.functions";

describe("endSession", () => {
  it("clears both server-side login cookies at the root path", async () => {
    await expect(endSession()).resolves.toEqual({ ok: true });
    expect(mocks.deleteCookie).toHaveBeenCalledWith("bd_session", { path: "/" });
    expect(mocks.deleteCookie).toHaveBeenCalledWith("cm_tokens", { path: "/" });
  });
});
