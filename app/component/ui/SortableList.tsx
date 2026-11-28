"use client";

import { useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { GripVertical } from "lucide-react";
import { cn, focusRing } from "./cn";

export interface SortableListProps<T> {
  items: readonly T[];
  getKey: (item: T) => string;
  /** Names a row in its drag handle's accessible name. */
  getLabel: (item: T, index: number) => string;
  /** Called with the new order once a row has been moved. */
  onReorder: (next: T[]) => void;
  /** Content of one row, after the drag handle. */
  renderItem: (item: T, index: number) => ReactNode;
  /** Turns reordering off (e.g. while the order is being saved). */
  disabled?: boolean;
  className?: string;
  itemClassName?: string;
}

/** The list with the item at `from` moved to `to`; the others keep their relative order. */
function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Pointer travel (px) before a press becomes a drag, so a plain click moves nothing. */
const DRAG_THRESHOLD = 4;
/** Auto-scroll speed (px per second) with the pointer one edge zone deep; up to twice this further out. */
const SCROLL_SPEED = 400;
/** How long rows take to slide to a new place. */
const SLIDE_MS = 200;
/** Presses on these are left to the control itself (the drag handle excepted). */
const CONTROLS = "button, a, input, select, textarea, label";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Animates a row from `offset` px away back to its place in the layout. */
function slideBack(element: HTMLElement, offset: number) {
  if (!offset || reducedMotion()) return;
  element.animate(
    [
      { translate: `0 ${offset}px`, zIndex: 10 },
      { translate: "0 0", zIndex: 10 },
    ],
    { duration: SLIDE_MS, easing: "ease-out" },
  );
}

/** The nearest element (from `element` up) that is currently scrolling vertically. */
function scrollParent(element: HTMLElement): HTMLElement | null {
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

/**
 * Vertical list reordered by pressing a row and dragging it: with a mouse or pen anywhere on the row except its
 * controls, by touch with the grip handle (so the list still scrolls). The held row follows the pointer while the
 * others slide out of its way, leaving an outlined space where it will land; the list auto-scrolls near its edges,
 * and Escape cancels. From the keyboard, focus a row's grip and press the up / down arrow keys.
 */
export function SortableList<T>({ items, getKey, getLabel, onReorder, renderItem, disabled, className, itemClassName }: SortableListProps<T>) {
  const list = useRef<HTMLOListElement>(null);
  const announcement = useRef<HTMLSpanElement>(null);
  // Each row's last layout position, to animate it from there when the order changes.
  const positions = useRef(new Map<string, number>());
  const lastOrder = useRef("");
  // Ends the drag in progress without moving anything; null when nothing is being dragged.
  const cancelDrag = useRef<(() => void) | null>(null);
  const order = items.map(getKey).join("\n");

  useLayoutEffect(() => {
    const changed = lastOrder.current !== order;
    lastOrder.current = order;
    const next = new Map<string, number>();
    for (const row of Array.from(list.current?.children ?? []) as HTMLElement[]) {
      const key = row.dataset.key!;
      const before = positions.current.get(key);
      next.set(key, row.offsetTop);
      if (changed && before !== undefined) slideBack(row, before - row.offsetTop);
    }
    positions.current = next;
  });

  // A drag can't survive its list changing under it.
  useEffect(() => () => cancelDrag.current?.(), [order, disabled]);

  /** Moves the row at `from` to `to`, and says so to screen readers. */
  const reorder = (from: number, to: number) => {
    if (announcement.current) announcement.current.textContent = `Moved to position ${to + 1} of ${items.length}.`;
    onReorder(moveItem(items, from, to));
  };

  const startDrag = (e: ReactPointerEvent<HTMLLIElement>, from: number) => {
    if (disabled || cancelDrag.current || e.button !== 0 || !e.isPrimary) return;
    const target = e.target as Element;
    if (!target.closest("[data-sort-handle]") && (e.pointerType === "touch" || target.closest(CONTROLS))) return;
    e.preventDefault(); // no text selection or native image drag

    const container = list.current!;
    const row = e.currentTarget;
    const others = (Array.from(container.children) as HTMLElement[]).filter((child) => child !== row);
    const { pointerId, clientY: startY } = e;
    const grabbedAt = startY - row.getBoundingClientRect().top;
    let pointerY = startY;
    let offset = 0;
    let to = from;
    let dragging = false;
    let scroller: HTMLElement | null = null;
    let frame = 0;
    let lastTime = 0;

    /** Moves the rows between the held row's old and new places out of the way, and outlines the space they leave. */
    const openGap = () => {
      const shift = row.offsetHeight + (parseFloat(getComputedStyle(container).rowGap) || 0);
      others.forEach((other, i) => {
        const by = i >= from && i < to ? -shift : i >= to && i < from ? shift : 0;
        other.style.translate = by ? `0 ${by}px` : "";
      });
      // Moving down, the space ends where the last row that moved up used to end.
      const top = to > from ? others[to - 1].offsetTop + others[to - 1].offsetHeight - row.offsetHeight : to < from ? others[to].offsetTop : row.offsetTop;
      container.style.setProperty("--slot-top", `${top}px`);
      container.style.setProperty("--slot-left", `${row.offsetLeft}px`);
      container.style.setProperty("--slot-width", `${row.offsetWidth}px`);
      container.style.setProperty("--slot-height", `${row.offsetHeight}px`);
    };

    /** Moves the held row under the pointer (kept inside the list) and finds where it would land. */
    const follow = () => {
      const listTop = container.getBoundingClientRect().top + container.clientTop - container.scrollTop;
      const first = container.firstElementChild as HTMLElement;
      const last = container.lastElementChild as HTMLElement;
      const min = first.offsetTop - row.offsetTop;
      const max = last.offsetTop + last.offsetHeight - row.offsetTop - row.offsetHeight;
      offset = Math.max(min, Math.min(pointerY - grabbedAt - listTop - row.offsetTop, max));
      row.style.translate = `0 ${offset}px`;
      // A row gives way once the held row's leading edge passes its middle. Measured on layout positions
      // (offsetTop), which the shifted rows don't change, so the gap can't flicker back and forth.
      const top = row.offsetTop + offset;
      to = others.filter((other, i) => other.offsetTop + other.offsetHeight / 2 < (i < from ? top : top + row.offsetHeight)).length;
      openGap();
    };

    const step = (time: number) => {
      const seconds = lastTime ? Math.min(time - lastTime, 50) / 1000 : 0;
      lastTime = time;
      if (scroller) {
        const box = scroller.getBoundingClientRect();
        const zone = Math.min(row.offsetHeight, box.height / 3);
        const past = Math.min(0, pointerY - box.top - zone) + Math.max(0, pointerY - box.bottom + zone);
        if (past) scroller.scrollTop += Math.sign(past) * Math.ceil(Math.min(Math.abs(past) / zone, 2) * SCROLL_SPEED * seconds);
      }
      follow();
      frame = requestAnimationFrame(step);
    };

    const finish = (drop: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
      cancelAnimationFrame(frame);
      cancelDrag.current = null;
      if (!dragging) return;
      if (drop) follow(); // the pointer may have moved since the last frame
      // Where each row is on screen, then drop every drag style at once and see how far that moved it.
      const rows = [row, ...others];
      const seen = rows.map((element) => element.getBoundingClientRect().top);
      delete row.dataset.dragging;
      delete container.dataset.sorting;
      document.documentElement.classList.remove("sorting");
      for (const element of rows) element.style.transition = element.style.translate = "";
      const shifts = rows.map((element, i) => seen[i] - element.getBoundingClientRect().top);
      if (drop && to !== from) {
        // Every row slides into its new place from where it was when the row was let go.
        rows.forEach((element, i) => positions.current.set(element.dataset.key!, element.offsetTop + shifts[i]));
        reorder(from, to);
      } else rows.forEach((element, i) => slideBack(element, shifts[i]));
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      pointerY = event.clientY;
      if (dragging || Math.abs(pointerY - startY) < DRAG_THRESHOLD) return;
      dragging = true;
      row.setPointerCapture(pointerId);
      row.dataset.dragging = "";
      container.dataset.sorting = "";
      if (!reducedMotion()) for (const other of others) other.style.transition = `translate ${SLIDE_MS}ms ease-out`;
      document.documentElement.classList.add("sorting");
      scroller = scrollParent(container);
      frame = requestAnimationFrame(step);
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      pointerY = event.clientY;
      finish(true);
    };
    const onCancel = (event: PointerEvent) => event.pointerId === pointerId && finish(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Only the drag is cancelled: the page's own Escape (zoom out, close) must not also fire.
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
    cancelDrag.current = () => finish(false);
  };

  return (
    <>
      <ol
        ref={list}
        className={cn(
          "relative flex flex-col gap-1 py-1",
          // The outlined space the held row will drop into.
          "data-sorting:before:pointer-events-none data-sorting:before:absolute data-sorting:before:top-(--slot-top) data-sorting:before:left-(--slot-left) data-sorting:before:h-(--slot-height) data-sorting:before:w-(--slot-width)",
          "data-sorting:before:border data-sorting:before:border-dashed data-sorting:before:border-brand data-sorting:before:bg-brand-soft motion-safe:data-sorting:before:transition-[top] motion-safe:data-sorting:before:duration-200",
          className,
        )}
      >
        {items.map((item, index) => {
          const key = getKey(item);
          return (
            <li
              key={key}
              data-key={key}
              onPointerDown={(e) => startDrag(e, index)}
              onDragStart={(e) => e.preventDefault()}
              className={cn(
                "relative flex items-center gap-2",
                !disabled && "cursor-grab select-none",
                "data-dragging:z-10 data-dragging:bg-surface-3 data-dragging:shadow-[0_0_14px_var(--hud-glow)] data-dragging:outline-1 data-dragging:outline-brand",
                itemClassName,
              )}
            >
              {/* aria-disabled rather than disabled, so the grip keeps focus while a new order is being saved. */}
              <button
                type="button"
                data-sort-handle
                aria-disabled={disabled || undefined}
                aria-label={`Reorder ${getLabel(item, index)}: press the up or down arrow key`}
                title="Drag to reorder"
                onKeyDown={(e) => {
                  const to = index + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
                  if (to === index) return;
                  e.preventDefault(); // the arrow keys move the row instead of scrolling
                  if (!disabled && to >= 0 && to < items.length) reorder(index, to);
                }}
                className={cn("flex shrink-0 touch-none items-center self-stretch text-muted aria-disabled:opacity-50", !disabled && "cursor-grab hover:text-foreground", focusRing)}
              >
                <GripVertical size={16} aria-hidden />
              </button>
              {renderItem(item, index)}
            </li>
          );
        })}
      </ol>
      <span ref={announcement} className="sr-only" aria-live="polite" />
    </>
  );
}
