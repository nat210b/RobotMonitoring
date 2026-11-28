"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "./Button";
import { cn, focusRing } from "./cn";

export interface Slide {
  key: string;
  src: string;
  alt: string;
}

export interface SlideshowProps {
  /** Accessible name of the whole slideshow. */
  label: string;
  slides: Slide[];
  /** How long each slide is held before cutting to the next. */
  intervalMs?: number;
  /** Slide shown first. */
  initialIndex?: number;
  /** Makes the picture a button (e.g. to enlarge it), called with the slide on screen. */
  onSlideClick?: (index: number) => void;
  /** Accessible name and tooltip of that button. */
  slideClickLabel?: string;
  /** Classes of the picture frame. */
  frameClassName?: string;
  /** Size limits of the picture, e.g. "max-h-60 max-w-full". */
  imageClassName?: string;
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function watchReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Looping picture slideshow with jump cuts: no slide or fade, the next picture simply replaces the current one.
 * Every picture stays mounted in the same grid cell, so all are loaded before their turn and the frame keeps
 * the size of the largest one instead of jumping. With a single slide it is just that picture. It starts paused
 * when the user asks for reduced motion.
 */
export function Slideshow({ label, slides, intervalMs = 1500, initialIndex = 0, onSlideClick, slideClickLabel, frameClassName, imageClassName }: SlideshowProps) {
  const [index, setIndex] = useState(initialIndex);
  const reducedMotion = useSyncExternalStore(watchReducedMotion, () => window.matchMedia(REDUCED_MOTION).matches, () => false);
  // The user's Play / Pause press; null until they press one, so the motion preference decides.
  const [choice, setChoice] = useState<boolean | null>(null);
  const playing = choice ?? !reducedMotion;
  const count = slides.length;
  const current = Math.min(index, Math.max(0, count - 1)); // slides can be removed while showing

  // One timeout per slide, so picking a step gives it the full time too.
  useEffect(() => {
    if (!playing || count < 2) return;
    const timer = window.setTimeout(() => setIndex((current + 1) % count), intervalMs);
    return () => window.clearTimeout(timer);
  }, [playing, current, count, intervalMs]);

  if (!count) return null;

  const pictures = slides.map((slide, i) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={slide.key}
      src={slide.src}
      alt={slide.alt}
      className={cn("col-start-1 row-start-1 block h-auto w-auto object-contain", imageClassName, i !== current && "invisible")}
    />
  ));
  const frame = cn("grid w-full place-items-center overflow-hidden border border-border bg-surface-3/50 p-2", frameClassName);

  return (
    <div role="region" aria-roledescription="carousel" aria-label={label} className="flex w-full flex-col gap-2">
      {onSlideClick ? (
        <button
          type="button"
          onClick={() => onSlideClick(current)}
          aria-label={slideClickLabel}
          title={slideClickLabel}
          className={cn(frame, "cursor-zoom-in transition-colors hover:border-brand", focusRing)}
        >
          {pictures}
        </button>
      ) : (
        <div className={frame}>{pictures}</div>
      )}
      {count > 1 && (
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" className="shrink-0 px-2" onClick={() => setChoice(!playing)} aria-label={playing ? "Pause slideshow" : "Play slideshow"} title={playing ? "Pause" : "Play"}>
            {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
          </Button>
          <ol className="flex min-w-0 flex-1 flex-wrap gap-1">
            {slides.map((slide, i) => (
              <li key={slide.key}>
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Show step ${i + 1}`}
                  aria-current={i === current ? "step" : undefined}
                  className={cn(
                    "h-8 min-w-8 border px-1 text-xs tabular-nums",
                    i === current ? "border-brand bg-brand font-bold text-on-brand" : "border-line text-muted hover:border-brand hover:text-foreground",
                    focusRing,
                  )}
                >
                  {i + 1}
                </button>
              </li>
            ))}
          </ol>
          <span className="shrink-0 text-xs text-muted tabular-nums" aria-hidden>
            Step {current + 1} / {count}
          </span>
        </div>
      )}
    </div>
  );
}
