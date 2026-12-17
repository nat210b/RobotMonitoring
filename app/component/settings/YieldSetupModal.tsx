"use client";

import { useState, type FormEvent } from "react";
import { Button, Modal, cn } from "../ui";
import { controlClass } from "../ui/Field";
import { DEFAULT_YIELD_LIMITS, trimPct } from "@/app/lib/yieldTone";
import type { Settings } from "./useSettings";
import { ROOM_SECTIONS } from "../room/floorPlan";
import { timeToMinutes, UPH_DEFAULT_END, UPH_DEFAULT_START } from "@/app/lib/presentationLogs";

/** Planned output of a section per hour: the saved setting, else floorPlan's default. */
const uphOf = (settings: Settings, id: string) => settings.sectionUph[id] ?? ROOM_SECTIONS.find((s) => s.id === id)?.sectionUph ?? 0;
const countOf = (settings: Settings, id: string, key: "machines" | "robots") => settings.sectionCounts[id]?.[key] ?? ROOM_SECTIONS.find((s) => s.id === id)?.machineIds.length ?? 0;
const uphValid = (v: string) => v.trim() !== "" && Number.isInteger(Number(v)) && Number(v) >= 0;

const pct = (v: string) => (v.trim() === "" ? NaN : Number(v));
const inRange = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;
/** Yield cut-offs are stored as fail % limits (see yieldTone.ts); the dialog shows them as yield %. */
const toYield = (failPct: number) => trimPct(100 - failPct);

/**
 * "Setup" dialog opened from the settings drawer: where the yield turns red and green, as three columns
 * (Red below X · Amber between · Green from Y). The target line on a section's yield chart sits at the green
 * cut-off. Below it, the planned output (UPH) of each section that drives the /show mock logs. Edits stay in a draft until Save; mount it only while open so the draft starts fresh each time.
 */
export function YieldSetupModal({ settings, onChange, onClose }: { settings: Settings; onChange: (patch: Partial<Settings>) => void; onClose: () => void }) {
  const [red, setRed] = useState(toYield(settings.critFailPct));
  const [green, setGreen] = useState(toYield(settings.warnFailPct));
  const [uph, setUph] = useState<Record<string, string>>(() => Object.fromEntries(ROOM_SECTIONS.map((s) => [s.id, String(uphOf(settings, s.id))])));
  const [machines, setMachines] = useState<Record<string, string>>(() => Object.fromEntries(ROOM_SECTIONS.map((s) => [s.id, String(countOf(settings, s.id, "machines"))])));
  const [robotsN, setRobotsN] = useState<Record<string, string>>(() => Object.fromEntries(ROOM_SECTIONS.map((s) => [s.id, String(countOf(settings, s.id, "robots"))])));
  const [uphStart, setUphStart] = useState(settings.uphStart);
  const [uphEnd, setUphEnd] = useState(settings.uphEnd);
  const [submitted, setSubmitted] = useState(false);
  const timeBad = Number.isNaN(timeToMinutes(uphStart)) || Number.isNaN(timeToMinutes(uphEnd));
  const uphBad = ROOM_SECTIONS.some((s) => !uphValid(uph[s.id] ?? "") || !uphValid(machines[s.id] ?? "") || !uphValid(robotsN[s.id] ?? ""));
  const uphTotal = ROOM_SECTIONS.reduce((sum, s) => sum + (uphValid(uph[s.id] ?? "") ? Number(uph[s.id]) : 0), 0);

  const redN = pct(red);
  const greenN = pct(green);
  const error = !inRange(redN) || !inRange(greenN) ? "Enter 0–100." : redN >= greenN ? "Red must be lower than green." : undefined;

  const save = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (error || uphBad || timeBad) return;
    // Keep only the sections changed from floorPlan's default, so a new default still reaches the rest.
    const sectionUph = Object.fromEntries(ROOM_SECTIONS.filter((s) => Number(uph[s.id]) !== (s.sectionUph ?? 0)).map((s) => [s.id, Number(uph[s.id])]));
    // Likewise keep only the machine / robot counts that differ from the section's own machine count.
    const sectionCounts = Object.fromEntries(
      ROOM_SECTIONS.filter((s) => Number(machines[s.id]) !== s.machineIds.length || Number(robotsN[s.id]) !== s.machineIds.length).map((s) => [s.id, { machines: Number(machines[s.id]), robots: Number(robotsN[s.id]) }]),
    );
    onChange({ critFailPct: 100 - redN, warnFailPct: 100 - greenN, sectionUph, sectionCounts, uphStart, uphEnd });
    onClose();
  };

  const reset = () => {
    setRed(toYield(DEFAULT_YIELD_LIMITS.critFailPct));
    setGreen(toYield(DEFAULT_YIELD_LIMITS.warnFailPct));
    setUphStart(UPH_DEFAULT_START);
    setUphEnd(UPH_DEFAULT_END);
    setUph(Object.fromEntries(ROOM_SECTIONS.map((s) => [s.id, String(s.sectionUph ?? 0)])));
    setMachines(Object.fromEntries(ROOM_SECTIONS.map((s) => [s.id, String(s.machineIds.length)])));
    setRobotsN(Object.fromEntries(ROOM_SECTIONS.map((s) => [s.id, String(s.machineIds.length)])));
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
      title="Yield & UPH setup"
      width="w-[42rem]"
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

        <h3 className="hud-title mt-3 text-sm font-semibold">Section UPH (/show)</h3>
        <p className="text-xs text-muted">Planned output per hour of the whole section, from the start time up to the end time. Machines and Robots are the counts shown on the list of each section.</p>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label className="flex items-center gap-2">
            <span className="font-medium whitespace-nowrap">Start time</span>
            <input type="time" step={60} value={uphStart} aria-invalid={(submitted && timeBad) || undefined} onChange={(e) => setUphStart(e.target.value)} className={cn(controlClass, "min-w-0 flex-1 text-left", submitted && timeBad && "border-danger")} />
          </label>
          <label className="flex items-center gap-2">
            <span className="font-medium whitespace-nowrap">End time</span>
            <input type="time" step={60} value={uphEnd} aria-invalid={(submitted && timeBad) || undefined} onChange={(e) => setUphEnd(e.target.value)} className={cn(controlClass, "min-w-0 flex-1 text-left", submitted && timeBad && "border-danger")} />
          </label>
        </div>
        <ul className="flex flex-col gap-1.5">
          <li className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_7rem] gap-2 text-[10px] tracking-wider text-muted" aria-hidden>
            <span>SECTION</span>
            <span>MACHINES</span>
            <span>ROBOTS</span>
            <span>UPH</span>
          </li>
          {ROOM_SECTIONS.map((s, i) => {
            const field = (values: Record<string, string>, set: (fn: (prev: Record<string, string>) => Record<string, string>) => void, label: string, placeholder: string) => (
              <input type="number" inputMode="numeric" min={0} step={1} placeholder={placeholder} aria-label={`${s.label} ${label}`} aria-invalid={(submitted && !uphValid(values[s.id] ?? "")) || undefined} value={values[s.id] ?? ""} onChange={(e) => set((prev) => ({ ...prev, [s.id]: e.target.value }))} className={cn(controlClass, "min-w-0 text-left", submitted && !uphValid(values[s.id] ?? "") && "border-danger")} />
            );
            return (
              <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_7rem] items-center gap-2">
                <span className="min-w-0 truncate text-sm font-medium" title={s.label}>
                  {i + 1}. {s.label}
                </span>
                {field(machines, setMachines, "machines", "Mach.")}
                {field(robotsN, setRobotsN, "robots", "Robots")}
                {field(uph, setUph, "UPH", "UPH")}
              </li>
            );
          })}
        </ul>
        <p className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2 border-t border-line pt-2 text-sm font-semibold">
          <span>Total UPH</span>
          <span className="px-3 font-mono tabular-nums">{uphTotal.toLocaleString()}</span>
        </p>
        {submitted && timeBad && <p role="alert" className="text-xs text-danger">Enter a start and an end time.</p>}
        {submitted && uphBad && <p role="alert" className="text-xs text-danger">UPH, machines and robots must be whole numbers, 0 or more.</p>}
      </form>
    </Modal>
  );
}
