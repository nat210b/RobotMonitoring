"use client";

import { Activity, Layers, Moon, Power, Settings as GearIconBase, SlidersHorizontal, Sun, Tag, X } from "lucide-react";
import { Button, OptionCard, Sidebar, StatusIcon, useDismiss } from "../ui";
import type { Settings } from "./useSettings";
import type { BuildInfo } from "@/app/lib/buildInfo.server";

export const GearIcon = () => <GearIconBase size={16} aria-hidden />;
const CloseIcon = () => <X size={16} aria-hidden />;
const SunIcon = () => <Sun size={16} aria-hidden />;
const MoonIcon = () => <Moon size={16} aria-hidden />;
const LayersIcon = () => <Layers size={16} aria-hidden />;
const TagIcon = () => <Tag size={16} aria-hidden />;
const PulseIcon = () => <Activity size={16} aria-hidden />;

const Heading = ({ title }: { title: string }) => <h3 className="hud-title mb-3 text-sm font-semibold">{title}</h3>;

const bar = "h-1.5";

/**
 * Settings drawer: room-view toggles and theme, laid out as grids of option cards at the bottom of the drawer,
 * with a Close button under them. Also closes when the user clicks anywhere outside it (the room, the log, …)
 * or presses Escape.
 */
export function SettingsPanel({ settings, onChange, onClose, onSetup, buildInfo, className }: { settings: Settings; onChange: (patch: Partial<Settings>) => void; onClose: () => void; /** Opens the yield Setup dialog (fail % limits). */ onSetup?: () => void; buildInfo?: BuildInfo; className?: string }) {
  const ref = useDismiss<HTMLElement>(onClose);
  return (
    <Sidebar
      ref={ref}
      side="right"
      className={className}
      footer={
        <div className="flex flex-col gap-3">
          {buildInfo && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs text-foreground">
              <dt className="font-semibold">Version</dt>
              <dd className="m-0 font-mono">v{buildInfo.version}</dd>
              <dt className="font-semibold">Build ID</dt>
              <dd className="m-0 truncate font-mono" title={buildInfo.buildId}>{buildInfo.buildId}</dd>
            </dl>
          )}
          <Button variant="secondary" fullWidth onClick={onClose}>
            Close
          </Button>
        </div>
      }
      title={
        <span className="block">
          <span className="block text-xs font-normal text-muted">Preferences</span>
          <span className="block text-lg font-semibold">Settings</span>
        </span>
      }
      actions={
        <Button variant="secondary" size="sm" onClick={onClose} aria-label="Close settings">
          <CloseIcon />
        </Button>
      }
    >
      {/* The options sit at the bottom, near the Settings button (bottom right of the room); mt-auto rather than
          justify-end, so a panel too short for them still scrolls to the first one. */}
      <div className="flex min-h-full flex-col">
        {onSetup && (
          <section className="mt-auto mb-6">
            <Heading title="Yield & UPH" />
            <Button variant="secondary" fullWidth onClick={onSetup}>
              <SlidersHorizontal size={16} aria-hidden /> Setup
            </Button>
          </section>
        )}

        <section>
          <Heading title="Room view" />
          <div className="grid grid-cols-2 gap-2">
            <OptionCard
              label="Sections"
              icon={<LayersIcon />}
              selected={settings.showHighlight}
              onClick={() => onChange({ showHighlight: !settings.showHighlight })}
              preview={<span className="h-8 w-14 border border-dashed border-brand bg-brand/25" />}
            />
            <OptionCard
              label="Names"
              icon={<TagIcon />}
              selected={settings.showSectionNames}
              onClick={() => onChange({ showSectionNames: !settings.showSectionNames })}
              preview={<span className="bg-brand px-2 py-0.5 text-[10px] font-bold text-white">UPG</span>}
            />
            <OptionCard
              label="Power"
              icon={<PowerIcon />}
              selected={settings.showPowerIcons}
              onClick={() => onChange({ showPowerIcons: !settings.showPowerIcons })}
              preview={<StatusIcon kind="power-off" className="size-8" />}
            />
            <OptionCard
              label="Status"
              icon={<PulseIcon />}
              selected={settings.showMachineStatus}
              onClick={() => onChange({ showMachineStatus: !settings.showMachineStatus })}
              preview={<span className="bg-success px-2 py-0.5 text-[10px] font-bold text-white">PASS</span>}
            />
          </div>
        </section>

        <section className="mt-6">
          <Heading title="Theme" />
          <div className="grid grid-cols-2 gap-2">
            <OptionCard
              label="Light"
              icon={<SunIcon />}
              selected={settings.theme === "light"}
              onClick={() => onChange({ theme: "light" })}
              preview={
                <span className="flex w-full flex-col gap-1 bg-[oklch(97.38%_0.004_134.8)] p-2">
                  <span className={`${bar} w-6 bg-white`} />
                  <span className={`${bar} w-full bg-[oklch(80.36%_0.019_137.8)]`} />
                  <span className={`${bar} w-full bg-[oklch(80.36%_0.019_137.8)]`} />
                </span>
              }
            />
            <OptionCard
              label="Dark"
              icon={<MoonIcon />}
              selected={settings.theme === "dark"}
              onClick={() => onChange({ theme: "dark" })}
              preview={
                <span className="flex w-full flex-col gap-1 bg-[oklch(23.31%_0.026_258.3)] p-2">
                  <span className={`${bar} w-6 bg-[oklch(32.63%_0.030_258.3)]`} />
                  <span className={`${bar} w-full bg-[oklch(44.61%_0.030_257.7)]`} />
                  <span className={`${bar} w-full bg-[oklch(44.61%_0.030_257.7)]`} />
                </span>
              }
            />
          </div>
        </section>
      </div>
    </Sidebar>
  );
}

const PowerIcon = () => <Power size={16} aria-hidden />;
