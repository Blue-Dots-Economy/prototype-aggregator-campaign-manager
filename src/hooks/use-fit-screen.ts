import { useEffect, useRef, useState } from "react";

/** Laptop and up (1280 wide: beside the sidebar, narrower screens are too cramped for side by side): wide and tall enough for a page to sit in one screen. Below this the page scrolls as before. */
export const FIT_QUERY = "(min-width: 1280px) and (min-height: 760px)";
/** Shortest a fitted page may get; a shorter window scrolls instead of squashing the tables. */
const FLOOR = 560;

export function fitHeight({ matches, innerHeight, top, paddingBottom }: { matches: boolean; innerHeight: number; top: number; paddingBottom: number }): number | null {
  return matches ? Math.max(FLOOR, Math.floor(innerHeight - top - paddingBottom)) : null;
}

/**
 * Height that makes the element end at the bottom of the screen, or null on phones and short windows.
 * The element then lays out as a column whose one flexible box (a table, a list) scrolls inside itself.
 */
export function useFitScreen<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(FIT_QUERY);
    const update = () => {
      const main = el.closest("main");
      setHeight(fitHeight({
        matches: mq.matches,
        innerHeight: window.innerHeight,
        top: el.getBoundingClientRect().top + window.scrollY,
        paddingBottom: main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0,
      }));
    };
    update();
    window.addEventListener("resize", update);
    mq.addEventListener("change", update);
    return () => { window.removeEventListener("resize", update); mq.removeEventListener("change", update); };
  }, []);
  return { ref, height };
}
