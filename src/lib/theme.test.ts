import { afterEach, describe, expect, it } from "vitest";
import { getStoredTheme, resolveDark, setForcedDark } from "./theme";

const realWindow = globalThis.window;

function stubWindow(stored: string | null) {
  const store: Record<string, string> = stored === null ? {} : { "rozgar-theme": stored };
  globalThis.window = {
    localStorage: {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
    },
    matchMedia: () => ({ matches: false }),
  } as unknown as Window & typeof globalThis;
}

afterEach(() => {
  setForcedDark(false);
  globalThis.window = realWindow;
});

describe("stored theme default", () => {
  it("defaults to dark when nothing is stored", () => {
    stubWindow(null);
    expect(getStoredTheme()).toBe("dark");
    expect(resolveDark(getStoredTheme())).toBe(true);
  });

  it("defaults to dark when the stored value is not a theme", () => {
    stubWindow("neon");
    expect(getStoredTheme()).toBe("dark");
  });

  it("forced dark overrides a stored light choice", () => {
    stubWindow("light");
    expect(resolveDark(getStoredTheme())).toBe(false);
    setForcedDark(true);
    expect(resolveDark(getStoredTheme())).toBe(true);
  });

  it("keeps an explicit dark choice", () => {
    stubWindow("dark");
    expect(getStoredTheme()).toBe("dark");
    expect(resolveDark("dark")).toBe(true);
  });

  it("keeps an explicit system choice", () => {
    stubWindow("system");
    expect(getStoredTheme()).toBe("system");
  });

  it("defaults to dark on the server, where there is no window", () => {
    globalThis.window = undefined as unknown as Window & typeof globalThis;
    expect(getStoredTheme()).toBe("dark");
  });
});
