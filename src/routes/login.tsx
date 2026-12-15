import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Eye, EyeOff, Loader2, PhoneCall, Rocket, UserCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/auth/context";
import { landingFor } from "@/auth/permissions";
import { PILOT_SESSION_NOTICE, PILOT_SESSION_NOTICE_KEY } from "@/auth/pilot-session";
import { BlueDotsMark } from "@/components/layout/BlueDotsMark";
import { revealFrom, signInTransition } from "@/lib/reveal";

export const Route = createFileRoute("/login")({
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

const POINTS = [
  { icon: PhoneCall, text: "Plan each night's calls and launch them on Raya" },
  { icon: Rocket, text: "Follow every campaign as calls land, city by city" },
  { icon: UserCheck, text: "See which job seekers pick up, engage and apply" },
];

function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(PILOT_SESSION_NOTICE_KEY)) {
        setSessionExpired(true);
        window.sessionStorage.removeItem(PILOT_SESSION_NOTICE_KEY);
      }
    } catch { /* ignore */ }
  }, []);

  const clear = () => { setError(null); setSessionExpired(false); };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => setCapsLock(e.getModifierState?.("CapsLock") ?? false);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    clear();
    setPending(true);
    // Set before login(): the session lands mid-call, and AuthGate must not leave /login before the circle covers it.
    signInTransition.active = true;
    try {
      const role = await login(email, password);
      if (!role) {
        setError("That email and password don't match an active account.");
        return;
      }
      await revealFrom(submitRef.current, () => navigate({ to: landingFor(role, email.trim().toLowerCase()) }));
    } catch {
      setError("Sign-in could not reach the server. Check your connection and try again.");
    } finally {
      signInTransition.active = false;
      setPending(false);
    }
  };

  const notice = sessionExpired ? PILOT_SESSION_NOTICE : error;

  return (
    <div className="bd-scope grid min-h-screen w-full bg-background text-foreground lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r bg-linear-to-br from-accent via-card to-card lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div aria-hidden className="bd-dot-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
        <svg aria-hidden viewBox="0 0 600 600" className="pointer-events-none absolute -bottom-52 -right-52 h-[520px] w-[520px] overflow-visible">
          <circle className="bd-ring" cx="300" cy="300" r="290" fill="var(--brand-muted)" />
          <circle className="bd-ring bd-ring-2" cx="300" cy="300" r="290" fill="var(--brand-muted)" />
          <circle className="bd-ring bd-ring-3" cx="300" cy="300" r="290" fill="var(--brand-muted)" />
          <circle cx="300" cy="300" r="205" fill="var(--brand-soft)" />
          <circle cx="300" cy="300" r="130" fill="var(--primary)" stroke="var(--card)" strokeWidth="10" />
        </svg>

        <div className="bd-rise relative z-10 w-[200px]"><BlueDotsMark caption={false} className="items-start" /></div>

        <div className="relative z-10 max-w-md">
          <p className="bd-rise text-xs font-semibold uppercase tracking-[0.16em] text-primary">Operation Rozgar</p>
          <h2 className="bd-rise bd-rise-2 mt-3 text-4xl font-bold leading-tight tracking-tight text-brand-navy">
            Every call, every outcome, one view.
          </h2>
          <ul className="bd-rise bd-rise-3 mt-8 space-y-3">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-muted-foreground">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-card text-primary shadow-sm ring-1 ring-border">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 max-w-sm text-xs text-muted-foreground">
          Blue Dots AI makes local jobs and job seekers discoverable to each other.
        </p>
      </aside>

      <main className="flex items-center justify-center px-5 py-12 sm:px-8">
        <div className="bd-rise w-full max-w-sm">
          <div className="mb-10 w-[170px] lg:hidden"><BlueDotsMark caption={false} className="items-start" /></div>
          <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-1 text-sm text-muted-foreground">Use the account your admin created for you.</p>

          <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                required
                className="h-11"
                value={email}
                onChange={(e) => { setEmail(e.target.value); clear(); }}
                onKeyUp={onKey}
                aria-invalid={!!error || undefined}
                aria-describedby={notice ? "login-error" : undefined}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  className="h-11 pr-11"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); clear(); }}
                  onKeyUp={onKey}
                  onBlur={() => setCapsLock(false)}
                  aria-invalid={!!error || undefined}
                  aria-describedby={[notice && "login-error", capsLock && "caps-lock"].filter(Boolean).join(" ") || undefined}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                </button>
              </div>
              {capsLock && <p id="caps-lock" className="text-xs text-amber-700 dark:text-amber-400">Caps Lock is on.</p>}
            </div>

            {notice && (
              <p id="login-error" role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {notice}
              </p>
            )}

            <Button
              ref={submitRef}
              type="submit"
              className="h-11 w-full text-sm font-semibold transition-transform hover:-translate-y-px active:translate-y-0 active:scale-[.99]"
              disabled={pending || !email || !password}
            >
              {pending ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Signing in…</> : "Sign in"}
            </Button>
          </form>

          <p className="mt-8 text-xs text-muted-foreground">Forgot your password? Ask your Blue Dots admin to reset it.</p>
        </div>
      </main>
    </div>
  );
}
