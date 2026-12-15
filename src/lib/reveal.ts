/** Set while the sign-in circle is growing so AuthGate doesn't leave /login early. */
export const signInTransition = { active: false };

const EASE = "cubic-bezier(0.65,0,0.35,1)";

/** Grows a brand-blue circle from `from` to cover the screen, runs `go` (navigation, max 3 s), then fades out. */
export async function revealFrom(from: HTMLElement | null, go: () => Promise<unknown>): Promise<void> {
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!from || reduced || typeof document === "undefined") { await go(); return; }
  const r = from.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const w = window.innerWidth, h = window.innerHeight;
  const radius = Math.max(Math.hypot(cx, cy), Math.hypot(w - cx, cy), Math.hypot(cx, h - cy), Math.hypot(w - cx, h - cy));
  const el = document.createElement("div");
  Object.assign(el.style, {
    position: "fixed", left: `${cx - radius}px`, top: `${cy - radius}px`, width: `${radius * 2}px`, height: `${radius * 2}px`,
    borderRadius: "50%", background: "var(--brand-dot, #0074ff)", zIndex: "100", pointerEvents: "none", transform: "scale(0)",
  });
  document.body.appendChild(el);
  try {
    await el.animate([{ transform: "scale(0)" }, { transform: "scale(1)" }], { duration: 650, easing: EASE, fill: "forwards" }).finished;
    await Promise.race([go(), new Promise((res) => setTimeout(res, 3000))]);
    await el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: "forwards" }).finished;
  } finally {
    el.remove();
  }
}
