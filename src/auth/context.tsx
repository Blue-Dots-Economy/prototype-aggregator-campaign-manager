import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { resolveLogin } from "@/lib/reviewers.functions";
import { setFirstPassword } from "@/lib/samadhan-users.functions";
import { endSession, fetchSessionAlive } from "@/lib/session.functions";
import { canRestoreStoredSession, isPilotSessionError, pilotSessionLost, PILOT_SESSION_NOTICE_KEY } from "@/auth/pilot-session";

const STORAGE_KEY = "rozgar-auth";
const COOKIE_KEY = "rozgar_auth";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year
export type Role = "admin" | "user" | "ecosystem" | "jfc" | "jfc_readonly" | "hhh" | "samadhan" | "owner" | "coordinator" | "voicera";
export type Session = { email: string; role: Role; name?: string | null; district?: string | null; program?: string | null; nodeType?: string | null; nodeName?: string | null };

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((c) => c.startsWith(name + "="));
  return match ? decodeURIComponent(match.split("=")[1] ?? "") : null;
}

function writeCookie(name: string, value: string) {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}

function clearCookie(name: string) {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
}

type AuthContextValue = {
  session: Session | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  hydrated: boolean;
  /** "set-password": the password is right but someone else chose it; call again with the person's own `newPassword`. "create-password": the same, but the login has no password yet. */
  login: (email: string, password: string, newPassword?: string) => Promise<Session | "set-password" | "create-password" | null>;
  loginCoordinator: (identity: { email: string; name?: string | null; org_id?: string | null; aggregator_id?: string | null; district?: string | null }) => Session;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** The next login in this tab starts with its own filters and program, not the last person's. */
function clearTabChoices() {
  try {
    const store = window.sessionStorage;
    for (const k of Object.keys(store)) if (k.startsWith("bluedots_filters_") || k === "bd_program") store.removeItem(k);
  } catch { /* storage blocked */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const resolve = useServerFn(resolveLogin);
  const setFirst = useServerFn(setFirstPassword);
  const endServerSession = useServerFn(endSession);
  const sessionRef = useRef<Session | null>(null);
  const logoutRef = useRef<() => Promise<void>>(async () => {});
  const expiryHandledRef = useRef(false);
  const lastSessionCheckRef = useRef(0);
  const fetchAlive = useServerFn(fetchSessionAlive);
  const fetchAliveRef = useRef(fetchAlive);
  fetchAliveRef.current = fetchAlive;
  sessionRef.current = session;

  useEffect(() => {
    let cancelled = false;
    const clearStored = () => {
      try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
      clearCookie(COOKIE_KEY);
      queryClient.clear();
      void endServerSession().catch(() => { /* local clear already done */ });
    };
    const restore = (next: Session, raw: string) => {
      expiryHandledRef.current = false;
      setSession(next);
      try { window.localStorage.setItem(STORAGE_KEY, raw); } catch { /* ignore */ }
      writeCookie(COOKIE_KEY, raw);
    };

    const hydrate = async () => {
      if (typeof window !== "undefined") {
        try {
          let raw = window.localStorage.getItem(STORAGE_KEY);
          if (!raw) raw = readCookie(COOKIE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            // Admin and other roles restore unless the server says its signed cookie is gone or is for
            // another email; then the stale stored session is cleared (shared-browser safety).
            const ok = await canRestoreStoredSession(parsed, () => fetchAliveRef.current());
            if (cancelled) return;
            if (ok) restore(parsed, raw);
            else clearStored();
          }
        } catch { /* ignore */ }
      }
      if (!cancelled) setHydrated(true);
    };
    void hydrate();
    return () => { cancelled = true; };
  }, []);

  const login = async (email: string, password: string, newPassword?: string) => {
    const res = newPassword ? await setFirst({ data: { email, password, newPassword } }) : await resolve({ data: { email, password } });
    if ("mustSetPassword" in res && res.mustSetPassword) return "set-password" as const;
    if ("mustCreatePassword" in res && res.mustCreatePassword) return "create-password" as const;
    if (res?.role) {
      const s: Session = { email: email.trim().toLowerCase(), role: res.role, name: res.name ?? null, district: res.district ?? null, program: res.program ?? null, nodeType: res.node_type ?? null, nodeName: res.node_name ?? null };
      const raw = JSON.stringify(s);
      if (typeof window !== "undefined") {
        try { window.localStorage.setItem(STORAGE_KEY, raw); } catch { /* ignore */ }
        writeCookie(COOKIE_KEY, raw);
      }
      expiryHandledRef.current = false;
      setSession(s);
      queryClient.clear();
      return s;
    }
    return null;
  };

  const loginCoordinator = (identity: { email: string; name?: string | null; org_id?: string | null; aggregator_id?: string | null; district?: string | null }) => {
    const s: Session = { email: identity.email.trim().toLowerCase(), role: "coordinator", name: identity.name ?? null, district: identity.district ?? null, program: null, nodeType: "org", nodeName: identity.org_id ?? null };
    const raw = JSON.stringify(s);
    if (typeof window !== "undefined") {
      try { window.localStorage.setItem(STORAGE_KEY, raw); } catch { /* ignore */ }
      writeCookie(COOKIE_KEY, raw);
    }
    expiryHandledRef.current = false;
    setSession(s);
    queryClient.clear();
    return s;
  };

  const logout = async () => {
    try { await endServerSession(); } catch { /* local sign-out must still complete */ }
    if (typeof window !== "undefined") {
      try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
      clearCookie(COOKIE_KEY);
      clearTabChoices();
    }
    setSession(null);
    queryClient.clear();
  };
  logoutRef.current = logout;

  useEffect(() => {
    const handleError = (error: unknown) => {
      const current = sessionRef.current;
      if (!current || expiryHandledRef.current || !isPilotSessionError(error)) return;
      // Error text is only a hint ("Unauthorized" also means wrong scope); the signed cookie decides. One check per 30s.
      if (Date.now() - lastSessionCheckRef.current < 30_000) return;
      lastSessionCheckRef.current = Date.now();
      void pilotSessionLost(async () => ((await fetchAliveRef.current()).alive ? {} : null)).then(async (lost) => {
        if (!lost || expiryHandledRef.current || sessionRef.current?.email !== current.email) return;
        expiryHandledRef.current = true;
        try { window.sessionStorage.setItem(PILOT_SESSION_NOTICE_KEY, "1"); } catch { /* ignore */ }
        await logoutRef.current();
        navigate({ to: "/login", replace: true });
      });
    };

    const queryCache = queryClient.getQueryCache();
    const mutationCache = queryClient.getMutationCache();
    const previousQueryError = queryCache.config.onError;
    const previousMutationError = mutationCache.config.onError;
    queryCache.config.onError = (error, query) => {
      previousQueryError?.(error, query);
      handleError(error);
    };
    mutationCache.config.onError = (error, variables, onMutateResult, mutation, mutationContext) => {
      previousMutationError?.(error, variables, onMutateResult, mutation, mutationContext);
      handleError(error);
    };
    return () => {
      queryCache.config.onError = previousQueryError;
      mutationCache.config.onError = previousMutationError;
    };
  }, [navigate, queryClient]);

  return (
    <AuthContext.Provider value={{ session, isAuthenticated: !!session, isAdmin: session?.role === "admin", hydrated, login, loginCoordinator, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
