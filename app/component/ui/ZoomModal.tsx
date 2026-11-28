"use client";

import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "./cn";
import { usePresence } from "./usePresence";

const PREVIEW_TRANSITION_MS = 320; // matches --duration-slow in globals.css

export interface ZoomModalProps {
  open: boolean;
  /** Called when the dialog requests close (backdrop click, Esc, or close button). */
  onClose: () => void;
  /** Trigger / preview box the modal expands out from and shrinks back into. */
  originRef: RefObject<HTMLElement | null>;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Lightbox dialog that expands outward from `originRef` when opened and shrinks back into it on close.
 * Uses a native <dialog> kept mounted across the exit transition via `usePresence`.
 */
export function ZoomModal({ open, onClose, originRef, title, description, children, className }: ZoomModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const presence = usePresence(open, PREVIEW_TRANSITION_MS);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (presence.mounted && !dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [presence.mounted]);

  useLayoutEffect(() => {
    if (!presence.mounted) return;
    const frame = frameRef.current;
    const card = cardRef.current;
    if (!frame || !card) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      card.style.transition = "none";
      card.style.transform = "none";
      card.style.opacity = presence.visible ? "1" : "0";
      return;
    }

    const offsetTransform = () => {
      const from = originRef.current?.getBoundingClientRect();
      const to = frame.getBoundingClientRect();
      if (!from || !to.width || !to.height) return null;
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      const scale = Math.min(from.width / to.width, from.height / to.height);
      return `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
    };

    if (open && !presence.visible) {
      card.style.transition = "none";
      card.style.transform = offsetTransform() ?? "scale(0.92)";
      card.style.opacity = "0.2";
    } else if (open && presence.visible) {
      card.style.transition = "transform var(--duration-slow) var(--ease), opacity var(--duration-base) var(--ease)";
      card.style.transform = "translate3d(0, 0, 0) scale(1)";
      card.style.opacity = "1";
    } else {
      card.style.transition = "transform var(--duration-slow) var(--ease), opacity var(--duration-slow) var(--ease)";
      card.style.transform = offsetTransform() ?? "scale(0.92)";
      card.style.opacity = "0";
    }
  }, [open, originRef, presence.mounted, presence.visible]);

  if (!presence.mounted) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        // Keep the dialog mounted while the shrink-back transition plays.
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 hidden h-dvh w-dvw max-h-none max-w-none items-center justify-center border-0 bg-transparent p-4 backdrop:bg-transparent open:flex"
    >
      <div
        aria-hidden
        onClick={onClose}
        className={cn(
          "fixed inset-0 bg-black/60 transition-opacity duration-(--duration-slow) ease-ui",
          presence.visible ? "opacity-100" : "opacity-0",
        )}
      />
      <div ref={frameRef} className="relative z-10 max-h-full max-w-full">
        <div
          ref={cardRef}
          className={cn(
            "hud flex max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-w-[min(20rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem-env(safe-area-inset-left)-env(safe-area-inset-right))] flex-col overflow-hidden border border-brand/50 bg-surface text-foreground shadow-lg",
            className,
          )}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <h2 id={titleId} className="hud-title text-base font-semibold">
                {title}
              </h2>
              {description && <p className="mt-0.5 truncate text-sm text-muted">{description}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 px-2 text-muted hover:text-foreground">
              ✕
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-5">{children}</div>
        </div>
      </div>
    </dialog>
  );
}

