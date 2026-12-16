import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Theme = "light" | "dark" | "system";
const KEY = "rozgar-theme";

// Dark by default. Only the pilot login can pick another theme; AppShell locks every other login to dark.
export function getStoredTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  try {
    const t = window.localStorage.getItem(KEY);
    if (t === "light" || t === "dark" || t === "system") return t;
  } catch { /* ignore */ }
  return "dark";
}
let forcedDark = false;
// Locks the page to dark whatever the stored choice; the stored choice is kept for the pilot login.
export function setForcedDark(on: boolean): void {
  forcedDark = on;
  applyTheme(getStoredTheme());
}
function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
}
export function resolveDark(theme: Theme): boolean {
  return forcedDark || theme === "dark" || (theme === "system" && systemPrefersDark());
}
export function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", resolveDark(theme));
}

type Ctx = { theme: Theme; setTheme: (t: Theme) => void };
const ThemeContext = createContext<Ctx | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(getStoredTheme);
  useEffect(() => { applyTheme(theme); }, [theme]);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => { if (getStoredTheme() === "system") applyTheme("system"); };
    mq.addEventListener?.("change", handler);
    return () => mq.removeEventListener?.("change", handler);
  }, []);
  // Stable, so effects that depend on it (AppShell) run only when their inputs change.
  const setTheme = useCallback((t: Theme) => {
    try { window.localStorage.setItem(KEY, t); } catch { /* ignore */ }
    setThemeState(t);
  }, []);
  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Ctx {
  const c = useContext(ThemeContext);
  if (!c) throw new Error("useTheme must be used within ThemeProvider");
  return c;
}

