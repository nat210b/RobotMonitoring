"use client";

import { useEffect } from "react";

/**
 * Puts the app in full screen on the first click, tap or key press: browsers refuse to do it on page load.
 * Only once per load, so leaving with Esc is respected.
 */
export function FullscreenOnFirstClick() {
  useEffect(() => {
    const events = ["click", "keydown"] as const;
    const remove = () => events.forEach((type) => window.removeEventListener(type, enter, true));
    const enter = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key === "Escape") return;
      remove();
      // Already full screen, or not supported (iPhone Safari): nothing to do.
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    };
    events.forEach((type) => window.addEventListener(type, enter, true)); // capture: before anything stops it
    return remove;
  }, []);
  return null;
}
