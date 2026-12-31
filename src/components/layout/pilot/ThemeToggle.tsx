import { flushSync } from "react-dom";
import { applyTheme, prefersDark, useTheme } from "@/lib/theme";

/** Day and night switch, kept in this browser. The new look opens as a circle from the switch where the browser can do it. */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const dark = prefersDark(theme);
  const flip = (el: HTMLElement) => {
    const next = dark ? "light" : "dark";
    const apply = () => { flushSync(() => setTheme(next)); applyTheme(next); };
    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { apply(); return; }
    const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    document.startViewTransition(apply).ready.then(() => {
      document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 550, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" });
    }).catch(() => { /* a skipped animation still switches the theme */ });
  };
  return (
    <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode" title={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={(e) => flip(e.currentTarget)} className="bd-theme">
      <span className="bd-theme-sky" aria-hidden><i className="bd-theme-stars" /><i className="bd-theme-cloud" /><i className="bd-theme-orb" /></span>
    </button>
  );
}
