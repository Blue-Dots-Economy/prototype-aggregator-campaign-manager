let el: HTMLAudioElement | null = null;
export function playSwoosh() {
  try {
    if (typeof window === "undefined") return;
    if (!el) {
      el = new Audio("/mail-sent.mp3");
      el.preload = "auto";
      el.volume = 0.5;
    }
    el.currentTime = 0;
    // play() rejects when the browser blocks audio; that must not surface as an unhandled rejection.
    el.play().catch(() => {});
  } catch { /* ignore */ }
}
