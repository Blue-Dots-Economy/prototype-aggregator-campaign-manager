// After sign-in, a blue circle grows from the button over the page; the app opens under it
// and the circle fades. While it runs, AuthGate must not leave /login on its own.
export const signInTransition = { active: false };

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Grow the circle from `from`, call `go` once the page is covered, then fade the circle out. */
export async function revealFrom(from: HTMLElement | null, go: () => unknown): Promise<void> {
  if (typeof document === "undefined" || !from || reducedMotion()) {
    await go();
    return;
  }
  const r = from.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const dot = document.createElement("div");
  dot.setAttribute("aria-hidden", "true");
  Object.assign(dot.style, {
    position: "fixed", left: `${x - radius}px`, top: `${y - radius}px`,
    width: `${radius * 2}px`, height: `${radius * 2}px`, borderRadius: "9999px",
    background: "#0062db", zIndex: "9999", pointerEvents: "none",
    transform: "scale(0)", transition: "transform 520ms cubic-bezier(.65,0,.35,1), opacity 320ms ease",
  });
  document.body.appendChild(dot);
  const wait = (ms: number) => new Promise((res) => window.setTimeout(res, ms));
  try {
    requestAnimationFrame(() => { dot.style.transform = "scale(1)"; });
    await wait(540);
    await go();
    await wait(120);
    dot.style.opacity = "0";
    await wait(340);
  } finally {
    dot.remove();
  }
}
