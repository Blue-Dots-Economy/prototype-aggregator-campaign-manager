import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/auth/context";
import { AuroraFlow } from "@/components/AuroraFlow";
import { PILOT_SESSION_NOTICE, PILOT_SESSION_NOTICE_KEY, postLoginPath } from "@/auth/pilot-session";
import { setForcedDark } from "@/lib/theme";


export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === "string" ? { redirect: search.redirect } : {},
  head: () => ({
    meta: [
      { title: "Sign in · Blue Dots Dashboard" },
      { name: "description", content: "Sign in to the Blue Dots operations dashboard." },
      { property: "og:title", content: "Sign in · Blue Dots Dashboard" },
      { property: "og:description", content: "Sign in to the Blue Dots operations dashboard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const router = useRouter();
  const { redirect } = Route.useSearch();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<false | "refused" | "unavailable">(false);
  const [sessionExpired, setSessionExpired] = useState(false);

  // The sign-in page is always dark; AppShell sets the theme again after sign-in.
  useEffect(() => { setForcedDark(true); }, []);
  // Fetch the People & Jobs code while the person types, so the page opens straight after sign-in.
  useEffect(() => { void router.preloadRoute({ to: "/user-level-analysis" }).catch(() => { /* it loads on open instead */ }); }, [router]);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(PILOT_SESSION_NOTICE_KEY)) {
        setSessionExpired(true);
        window.sessionStorage.removeItem(PILOT_SESSION_NOTICE_KEY);
      }
    } catch { /* ignore */ }
  }, []);

  const [pending, setPending] = useState(false);
  // First sign-in with a password someone else chose: the person sets their own before they get in.
  const [firstTime, setFirstTime] = useState<false | "set-password" | "create-password">(false);
  const [own, setOwn] = useState({ first: "", again: "" });
  const [ownError, setOwnError] = useState("");

  const onSetPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    if (own.first !== own.again) return setOwnError("The two passwords are not the same.");
    setPending(true);
    setOwnError("");
    try {
      const s = await login(email, password, own.first);
      if (s && typeof s !== "string") navigate({ to: postLoginPath(s, redirect) });
      else { setFirstTime(false); setPassword(""); setError("refused"); } // reset again, or switched off, since this step opened
    } catch (err) {
      setOwnError(err instanceof Error && err.message ? err.message : "Could not save your password. Try again.");
    } finally {
      setPending(false);
    }
  };

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    setSessionExpired(false);
    setPending(true);
    try {
      const s = await login(email, password);
      if (typeof s === "string") { setOwn({ first: "", again: "" }); setOwnError(""); setFirstTime(s); }
      else if (s) navigate({ to: postLoginPath(s, redirect) });
      else setError("refused");
    } catch {
      // Network or server failure: say so, it is not a wrong password.
      setError("unavailable");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="relative overflow-hidden flex min-h-screen w-full items-center justify-center bg-background px-4">
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="rozgar-blob rozgar-anim-a" style={{ top: "-10%", left: "-5%", width: "420px", height: "420px", background: "radial-gradient(circle at center, rgba(21,94,72,0.40), transparent 70%)" }} />
        <div className="rozgar-blob rozgar-anim-b" style={{ bottom: "-15%", right: "-10%", width: "480px", height: "480px", background: "radial-gradient(circle at center, rgba(16,185,129,0.40), transparent 70%)" }} />
        <div className="rozgar-blob rozgar-anim-c" style={{ top: "30%", right: "20%", width: "360px", height: "360px", background: "radial-gradient(circle at center, rgba(45,212,191,0.30), transparent 70%)" }} />
        <AuroraFlow />
      </div>

      <div className="relative z-10 w-full max-w-sm rounded-2xl border border-border bg-card/90 backdrop-blur-sm p-8 shadow-sm">

        <div className="flex flex-col items-center text-center">
          <h1 className="text-2xl font-semibold text-foreground">{firstTime === "create-password" ? "Create your password" : firstTime ? "Set your password" : "Dashboard"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{firstTime === "create-password" ? "You will use it every time you sign in." : firstTime ? "The one you were given works only once. Choose your own to continue." : "Sign in to continue"}</p>
        </div>

        {firstTime ? <form onSubmit={onSetPassword} className="mt-6 space-y-4">
          {/* Lets the browser save the new password under the right email. */}
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          {([["first", "New password"], ["again", "New password again"]] as const).map(([k, label]) => <div key={k} className="space-y-1.5">
            <label className="text-xs font-medium text-foreground" htmlFor={`own-${k}`}>{label}</label>
            <Input id={`own-${k}`} type="password" autoComplete="new-password" autoFocus={k === "first"} required minLength={8} maxLength={72} value={own[k]} onChange={(e) => { setOwn({ ...own, [k]: e.target.value }); setOwnError(""); }} aria-invalid={!!ownError || undefined} aria-describedby={ownError ? "own-error" : "own-help"} />
          </div>)}
          <p id="own-help" className="text-xs text-muted-foreground">At least 8 characters. Nobody else can see it.</p>
          {ownError && <p id="own-error" role="alert" className="text-xs text-rose-600">{ownError}</p>}
          <Button type="submit" className="h-11 w-full sm:h-9" disabled={pending}>{pending ? "Saving…" : "Save and sign in"}</Button>
          <Button type="button" variant="ghost" className="h-11 w-full sm:h-9" disabled={pending} onClick={() => { setFirstTime(false); setPassword(""); }}>Back</Button>
        </form> : <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground" htmlFor="email">Email</label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError(false); setSessionExpired(false); }}
              required
              aria-invalid={error === "refused" || undefined}
              aria-describedby={error ? "login-error" : undefined}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground" htmlFor="password">Password</label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(false); setSessionExpired(false); }}
              aria-invalid={error === "refused" || undefined}
              aria-describedby={error ? "login-error" : undefined}
            />
          </div>
          {sessionExpired && <p id="login-error" role="alert" className="text-xs text-rose-600">{PILOT_SESSION_NOTICE}</p>}
          {error && !sessionExpired && (
            <p id="login-error" role="alert" className="text-xs text-rose-600">{error === "unavailable" ? "Sign-in is not working right now. Your details may be correct, so try again in a few minutes." : "That email and password don't match a login."}</p>
          )}
          <Button type="submit" className="h-11 w-full sm:h-9" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
          <p className="text-center text-xs text-muted-foreground">Forgot your password? Ask the person who gave you this login to reset it.</p>
        </form>}
      </div>
    </div>
  );
}
