import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { CONCURRENCY_CAP_DEFAULT, getConcurrencyCap, useConcurrencyCap } from "./concurrency-cap";

function Cap() {
  return <span>{useConcurrencyCap()}</span>;
}

describe("useConcurrencyCap", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders the default first even when localStorage holds a cap, so hydration matches the server", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", { getItem: () => "5" });
    expect(getConcurrencyCap()).toBe(5);
    expect(renderToString(<Cap />)).toContain(`>${CONCURRENCY_CAP_DEFAULT}<`);
  });
});
