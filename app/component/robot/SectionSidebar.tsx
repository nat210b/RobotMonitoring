"use client";

import { useMemo, useState } from "react";
import { Badge, BarChart, Button, MiddleTruncate, Sidebar, SidebarItem, cn } from "../ui";
import { ROOM_LAYOUT, type RoomSection } from "../room/floorPlan";
import type { MachineVideo } from "@/app/lib/machineVideos";
import type { Robot } from "@/app/lib/robots";
import { putSectionOrder } from "@/app/lib/sectionOrder";
import { MachineVideoPanel } from "./MachineVideoPanel";

/** PASS / FAIL inspections per hour of the work day for the chart under the video. */
export type YieldChartData = {
  /** What the numbers cover: "All machines" or the picked machine's robot ID. */
  subject: string;
  /** Hour labels ("07:00", ...); absent when there are no logs today. */
  labels?: string[];
  pass?: number[];
  fail?: number[];
};

export interface SectionSidebarProps {
  section: RoomSection;
  /** Hourly PASS / FAIL of the section (or of the machine picked in its list). */
  yieldChart?: YieldChartData;
  /** Today's PASS / FAIL per machine id, shown as each row's yield %. */
  machineCounts?: Record<string, { pass: number; fail: number }>;
  /** The section's machine ids in their saved order (#1 first). */
  order: string[];
  /** Called with the new order once it is saved. */
  onOrderSaved: (machineIds: string[]) => void;
  /** Uploaded video of this section's machine type, if any. */
  video?: MachineVideo;
  onVideoChange: (video: MachineVideo | null) => void;
  onClose: () => void;
  /** Robot records keyed by machine id: each machine of the section is listed with its robot and power. */
  robots: Map<string, Robot>;
  /** Picks a machine (the camera zooms in on it). */
  onSelect: (machineId: string) => void;
  /** Machine currently zoomed in on, highlighted in the list. */
  activeId?: string | null;
  className?: string;
  /** Presentation mode: the video plays, but cannot be uploaded or removed, and the order cannot be edited. */
  readOnly?: boolean;
}

/**
 * One-line row label "N  robot ID - robot name", cut in the middle when too long ("RB-001 - SCARA…unit 12";
 * full text on hover). A machine without a robot record shows its machine id instead.
 */
function MachineLabel({ n, machineId, robot }: { n: number; machineId: string; robot?: Robot }) {
  const text = robot?.robotID ? [robot.robotID, robot.robotName].filter(Boolean).join(" - ") : machineId;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="shrink-0 text-xs text-muted tabular-nums">{n}</span>
      <MiddleTruncate text={text} />
    </span>
  );
}

/** Today's yield of one machine (pass / all inspections); "—" with no inspections today. Counts on hover. */
function YieldPercent({ counts }: { counts?: { pass: number; fail: number } }) {
  const total = counts ? counts.pass + counts.fail : 0;
  return (
    <span
      className={cn("w-9 text-right text-xs font-semibold tabular-nums", total ? "text-foreground" : "text-muted")}
      title={total ? `Yield today: ${counts!.pass}/${total} pass` : "No inspections today"}
    >
      {total ? `${Math.round((counts!.pass / total) * 100)}%` : "—"}
    </span>
  );
}

/**
 * Yield per hour: stacked PASS / FAIL columns along the work-day hours, with the yield (pass / all inspections
 * that hour × 100) as a line on the right-hand % scale. The line skips hours without inspections and joins the
 * hours either side, so it stays connected.
 */
function YieldChart({ data }: { data: YieldChartData }) {
  const { subject, labels, pass = [], fail = [] } = data;
  const yieldPct = useMemo(() => pass.map((p, i) => (p + fail[i] ? (p / (p + fail[i])) * 100 : null)), [pass, fail]);
  const passTotal = pass.reduce((a, b) => a + b, 0);
  const total = passTotal + fail.reduce((a, b) => a + b, 0);
  return (
    <section className="mt-5 flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">Yield / hrs</h3>
        <span className="min-w-0 truncate text-xs text-muted" title={subject}>
          {subject}
        </span>
      </div>
      {labels && total > 0 ? (
        <>
          <p className="text-xs text-muted">
            Today <b className="text-sm text-foreground">{Math.round((passTotal / total) * 100)}%</b> ({passTotal}/{total} pass)
          </p>
          <BarChart
            vertical
            height={120}
            labels={labels}
            series={[
              { label: "Pass", data: pass, color: "var(--success)" },
              { label: "Fail", data: fail, color: "var(--danger)" },
            ]}
            line={{ label: "Yield", data: yieldPct, color: "var(--brand)" }}
          />
          <ul className="flex gap-3 text-[11px] text-muted" aria-hidden>
            <li className="flex items-center gap-1"><span className="size-2 bg-success" /> Pass</li>
            <li className="flex items-center gap-1"><span className="size-2 bg-danger" /> Fail</li>
            <li className="flex items-center gap-1"><span className="h-0.5 w-3 bg-brand" /> Yield %</li>
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted">No inspections today.</p>
      )}
    </section>
  );
}

/**
 * Left side bar shown while a section is zoomed in: its name, the video of its machines, and its machines in
 * order (#1, #2, ...). Each section holds one machine type, and a video is stored per machine type, so the
 * section's video is its type's. "Edit order" moves machines up and down and saves the order to the database.
 */
export function SectionSidebar({ section, yieldChart, machineCounts, order, onOrderSaved, video, onVideoChange, onClose, robots, onSelect, activeId, className, readOnly }: SectionSidebarProps) {
  const type = ROOM_LAYOUT.find((m) => m.id === section.machineIds[0])?.type;
  // Order being edited; null when not editing.
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const move = (index: number, by: -1 | 1) =>
    setDraft((list) => {
      if (!list) return list;
      const next = [...list];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await putSectionOrder(section.id, draft);
      onOrderSaved(saved.machineIds);
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the order.");
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    setDraft(null);
    setError(null);
  };

  return (
    <Sidebar
      className={className}
      title={section.label}
      actions={
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Zoom out">
          ✕
        </Button>
      }
      footer={
        <Button variant="secondary" fullWidth onClick={onClose} disabled={saving}>
          Close
        </Button>
      }
    >
      {type && <MachineVideoPanel type={type} video={video} onChange={onVideoChange} readOnly={readOnly} />}
      {yieldChart && <YieldChart data={yieldChart} />}
      <section className="mt-5 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Machines</h3>
          {!readOnly && !draft && order.length > 1 && (
            <Button variant="ghost" size="sm" onClick={() => setDraft(order)}>
              Edit order
            </Button>
          )}
        </div>

        {draft ? (
          <>
            <ol className="flex flex-col gap-1">
              {draft.map((id, index) => (
                <li key={id} className="flex items-center gap-2 rounded-control bg-surface-3/60 py-1 pr-1 pl-3">
                  <span className="min-w-0 flex-1 text-sm font-medium">
                    <MachineLabel n={index + 1} machineId={id} robot={robots.get(id)} />
                  </span>
                  <Button variant="ghost" size="sm" className="px-2" disabled={index === 0 || saving} onClick={() => move(index, -1)} aria-label={`Move ${id} up`}>
                    ↑
                  </Button>
                  <Button variant="ghost" size="sm" className="px-2" disabled={index === draft.length - 1 || saving} onClick={() => move(index, 1)} aria-label={`Move ${id} down`}>
                    ↓
                  </Button>
                </li>
              ))}
            </ol>
            {error && (
              <p role="alert" className="text-xs text-danger">
                {error}
              </p>
            )}
            <div className="mt-2 flex gap-2">
              <Button size="sm" loading={saving} onClick={save}>
                Save order
              </Button>
              <Button variant="secondary" size="sm" disabled={saving} onClick={cancel}>
                Cancel
              </Button>
            </div>
          </>
        ) : (
          order.map((id, index) => {
            const robot = robots.get(id);
            const on = robot?.robotPower === true;
            return (
              <SidebarItem
                key={id}
                label={<MachineLabel n={index + 1} machineId={id} robot={robot} />}
                active={activeId === id}
                onClick={() => onSelect(id)}
                trailing={
                  <span className="flex items-center gap-2">
                    <Badge tone={on ? "brand" : "danger"}>{on ? "ON" : "OFF"}</Badge>
                    <YieldPercent counts={machineCounts?.[id]} />
                  </span>
                }
              />
            );
          })
        )}
      </section>
    </Sidebar>
  );
}
