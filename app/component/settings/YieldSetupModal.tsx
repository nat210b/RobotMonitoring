"use client";

import { useState, type FormEvent } from "react";
import { Button, Modal, cn } from "../ui";
import { controlClass } from "../ui/Field";
import { DEFAULT_YIELD_LIMITS, trimPct } from "@/app/lib/yieldTone";
import type { Settings } from "./useSettings";

const pct = (v: string) => (v.trim() === "" ? NaN : Number(v));
const inRange = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;
/** Yield cut-offs are stored as fail % limits (see yieldTone.ts); the dialog shows them as yield %. */
const toYield = (failPct: number) => trimPct(100 - failPct);

/**
 * "Setup" dialog opened from the settings drawer: where the yield turns red and green, as three columns
 * (Red below X · Amber between · Green from Y). The target line on a section's yield chart sits at the green
 * cut-off. Edits stay in a draft until Save; mount it only while open so the draft starts fresh each time.
 */
export function YieldSetupModal({ settings, onChange, onClose }: { settings: Settings; onChange: (patch: Partial<Settings>) => void; onClose: () => void }) {
  const [red, setRed] = useState(toYield(settings.critFailPct));
  const [green, setGreen] = useState(toYield(settings.warnFailPct));
  const [submitted, setSubmitted] = useState(false);

  const redN = pct(red);
  const greenN = pct(green);
  const error = !inRange(redN) || !inRange(greenN) ? "Enter 0–100." : redN >= greenN ? "Red must be lower than green." : undefined;

  const save = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (error) return;
    onChange({ critFailPct: 100 - redN, warnFailPct: 100 - greenN });
    onClose();
  };

  const reset = () => {
    setRed(toYield(DEFAULT_YIELD_LIMITS.critFailPct));
    setGreen(toYield(DEFAULT_YIELD_LIMITS.warnFailPct));
    setSubmitted(false);
  };

  const invalid = submitted && !!error;
  const box = (value: string, onValue: (v: string) => void, label: string) => (
    <span className="flex items-center gap-1.5">
      <input type="number" inputMode="decimal" min={0} max={100} step="any" aria-label={label} aria-invalid={invalid || undefined} value={value} onChange={(e) => onValue(e.target.value)} className={cn(controlClass, "min-w-0 flex-1 text-right", invalid && "border-danger")} />
      <span className="text-sm text-muted" aria-hidden>%</span>
    </span>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title="Yield setup"
      width="w-[30rem]"
      footer={
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={reset}>
            Reset to defaults
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="yield-setup-form" size="sm">
              Save
            </Button>
          </div>
        </div>
      }
    >
      <form id="yield-setup-form" onSubmit={save} noValidate className="flex flex-col gap-3">
        <h3 className="hud-title text-sm font-semibold">Yield colours</h3>
        <div className="grid grid-cols-3 gap-3">
          <div className="flex flex-col gap-2">
            <span className="bg-danger py-1.5 text-center text-xs font-bold text-white">Red</span>
            <span className="text-center text-xs text-muted">Below</span>
            {box(red, setRed, "Red: yield below")}
          </div>
          <div className="flex flex-col gap-2">
            <span className="bg-warning py-1.5 text-center text-xs font-bold text-black">Amber</span>
            <span className="text-center text-xs text-muted">Between</span>
            <span className="flex h-10 items-center justify-center border border-line bg-surface-2 px-1 font-mono text-sm tabular-nums">
              {trimPct(redN || 0)} – {trimPct((greenN || 0) - 0.01)}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <span className="bg-success py-1.5 text-center text-xs font-bold text-white">Green</span>
            <span className="text-center text-xs text-muted">From</span>
            {box(green, setGreen, "Green: yield from")}
          </div>
        </div>
        {invalid && <p role="alert" className="text-xs text-danger">{error}</p>}
      </form>
    </Modal>
  );
}
