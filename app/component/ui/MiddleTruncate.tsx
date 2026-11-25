import { cn } from "./cn";

/** Characters at the end that always show (when no word starts within `tailMax` of the end). */
const TAIL = 6;
/** Longest end kept when it can start at a word. */
const TAIL_MAX = 10;

/**
 * Splits `text` into a start that may be cut and an end that always shows: from a word start within the last
 * `tailMax` characters, else the last `tail` characters. The space before that word stays with the start, so it
 * is hidden with the cut text and the words still part when nothing is cut.
 */
function splitMiddle(text: string, tail = TAIL, tailMax = TAIL_MAX): [head: string, tail: string] {
  for (let i = Math.max(1, text.length - tailMax); i < text.length - 1; i++) {
    if (text[i - 1] === " " && text[i] !== " ") return [text.slice(0, i), text.slice(i)];
  }
  const cut = Math.max(0, text.length - tail);
  return [text.slice(0, cut), text.slice(cut)];
}

/**
 * One line of text that, when too wide, is cut in the middle ("RB-001 - SCARA…unit 12") instead of at the end,
 * so endings that tell items apart (unit numbers, "Ass'y") stay visible. The full text shows on hover.
 * Give it (or a parent) a width limit, e.g. `max-w-36`, or it simply grows to fit.
 */
export function MiddleTruncate({ text, className }: { text: string; className?: string }) {
  const [head, tail] = splitMiddle(text);
  return (
    <span className={cn("flex min-w-0", className)} title={text}>
      {/* whitespace-pre: keeps the space at the end of the start, which would otherwise collapse */}
      <span className="min-w-0 overflow-hidden text-ellipsis whitespace-pre">{head}</span>
      <span className="shrink-0 whitespace-pre">{tail}</span>
    </span>
  );
}
