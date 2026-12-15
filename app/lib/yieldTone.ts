/**
 * Yield colour rules. A section's yield (pass / all inspections × 100) is
 *   red    below  (100 - critFailPct)   default < 95 %   (more than 5 % fail)
 *   amber  below  (100 - warnFailPct)   default 95 – 97.99 %
 *   green  from   (100 - warnFailPct)   default 98 % and up
 * The two fail-% limits are editable in Settings → Setup. Keep this file free of server-only code.
 */
export type YieldLimits = {
  /** Fail % above this turns the yield amber (yield under 100 - warnFailPct). */
  warnFailPct: number;
  /** Fail % above this turns the yield red (yield under 100 - critFailPct). */
  critFailPct: number;
};

export const DEFAULT_YIELD_LIMITS: YieldLimits = { warnFailPct: 2, critFailPct: 5 };

export type YieldTone = "danger" | "warning" | "success";

export function yieldTone(yieldPct: number, { warnFailPct, critFailPct }: YieldLimits): YieldTone {
  if (yieldPct >= 100 - warnFailPct) return "success";
  if (yieldPct >= 100 - critFailPct) return "warning";
  return "danger";
}

/** Yield cut (not rounded) to `digits` decimals, so 97.996 reads "97.99" and never "98.00" while still amber. */
export function formatYield(yieldPct: number, digits = 2): string {
  const f = 10 ** digits;
  return (Math.floor(yieldPct * f + 1e-9) / f).toFixed(digits);
}

/** A percentage without trailing zeros: 98 → "98", 97.99 → "97.99". */
export const trimPct = (n: number) => String(Number(n.toFixed(2)));
