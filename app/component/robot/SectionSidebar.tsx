"use client";

import { useMemo, useState } from "react";
import { Badge, BarChart, Button, MiddleTruncate, Sidebar, SidebarItem, SortableList, cn } from "../ui";
import { ROOM_LAYOUT, type RoomSection } from "../room/floorPlan";
import type { MachineVideo } from "@/app/lib/machineVideos";
import type { SectionPanorama } from "@/app/lib/sectionPanoramas";
import type { Robot } from "@/app/lib/robots";
import { putSectionOrder } from "@/app/lib/sectionOrder";
import { formatCount } from "@/app/lib/formatCount";
import { DEFAULT_YIELD_LIMITS, formatYield, trimPct, yieldTone, type YieldLimits } from "@/app/lib/yieldTone";
import { MachineVideoPanel } from "./MachineVideoPanel";
import { SectionPanoramaPanel } from "./SectionPanoramaPanel";

/** The 360° video panel is hidden for now; set to true to bring it (and the way into the 360° viewer) back. */
const SHOW_360_PANEL = false;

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
  /** Target yield %: a dashed line on the chart (the green limit). */
  yieldTarget?: number;
  /** Fail-% limits that colour the yield (amber / red). */
  yieldLimits?: YieldLimits;
  /** Today's PASS / FAIL per machine id, shown as each row's yield %. */
  machineCounts?: Record<string, { pass: number; fail: number }>;
  /** Machine / robot counts shown beside the "Machines" heading (set in Settings → Setup). */
  counts?: { machines: number; robots: number };
  /** The section's machine ids in their saved order (#1 first). */
  order: string[];
  /** Called with the new order once it is saved. */
  onOrderSaved: (machineIds: string[]) => void;
  /** Uploaded video of this section's machine type, if any. */
  video?: MachineVideo;
  onVideoChange: (video: MachineVideo | null) => void;
  /** Uploaded video of this section itself (stored under the section id), if any. */
  sectionVideo?: MachineVideo;
  onSectionVideoChange: (video: MachineVideo | null) => void;
  /** The section's uploaded 360° points, in order (#1 first); a wide section can have several. */
  panoramaPoints: SectionPanorama[];
  onPanoramaPointsChange: (points: SectionPanorama[]) => void;
  /** Opens the full 360° viewer, starting at the given point (or the section's first when omitted). */
  onViewPanorama: (pointId?: string) => void;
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
function YieldPercent({ counts, limits }: { counts?: { pass: number; fail: number }; limits: YieldLimits }) {
  const total = counts ? counts.pass + counts.fail : 0;
  const tone = total ? yieldTone((counts!.pass / total) * 100, limits) : null;
  return (
    <span
      className={cn("w-11 text-right text-xs font-semibold tabular-nums", tone === "success" ? "text-success-light" : tone === "warning" ? "text-warning" : tone === "danger" ? "text-danger" : "text-muted")}
      title={total ? `Yield today: ${counts!.pass}/${total} pass` : "No inspections today"}
    >
      {total ? `${formatYield((counts!.pass / total) * 100, 1)}%` : "—"}
    </span>
  );
}

/**
 * Yield per hour: stacked PASS / FAIL columns along the work-day hours, with the yield (pass / all inspections
 * that hour × 100) as a line on the right-hand % scale. The line skips hours without inspections and joins the
 * hours either side, so it stays connected.
 */
function YieldChart({ data, target, limits }: { data: YieldChartData; target: number; limits: YieldLimits }) {
  const { subject, labels, pass = [], fail = [] } = data;
  const yieldPct = useMemo(() => pass.map((p, i) => (p + fail[i] ? (p / (p + fail[i])) * 100 : null)), [pass, fail]);
  const passTotal = pass.reduce((a, b) => a + b, 0);
  const total = passTotal + fail.reduce((a, b) => a + b, 0);
  const redBelow = 100 - limits.critFailPct;
  const greenFrom = 100 - limits.warnFailPct;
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
          <BarChart
            vertical
            height={120}
            labels={labels}
            series={[
              { label: "Pass", data: pass, color: "var(--success)" },
              { label: "Fail", data: fail, color: "var(--danger)" },
            ]}
            line={{ label: "Yield", data: yieldPct, color: "var(--brand)", target }}
          />
          <ul className="flex gap-3 text-[11px] text-muted" aria-hidden>
            <li className="flex items-center gap-1"><span className="size-2 bg-success" /> Pass</li>
            <li className="flex items-center gap-1"><span className="size-2 bg-danger" /> Fail</li>
            <li className="flex items-center gap-1"><span className="h-0.5 w-3 bg-brand" /> Yield %</li>
            <li className="flex items-center gap-1"><span className="w-3 border-t border-dashed border-foreground" /> Target {trimPct(target)}%</li>
          </ul>
          {/* Yield colour key, from the fail-% limits in Settings → Setup. Label + colour, not colour alone. */}
          <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted" aria-label="Yield colour legend">
            <li className="flex items-center gap-1"><span className="size-2 bg-danger" /> Red &lt; {trimPct(redBelow)}%</li>
            <li className="flex items-center gap-1"><span className="size-2 bg-warning" /> Amber {trimPct(redBelow)}–{trimPct(greenFrom - 0.01)}%</li>
            <li className="flex items-center gap-1"><span className="size-2 bg-success" /> Green ≥ {trimPct(greenFrom)}%</li>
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
 * section's video is its type's. "Edit order" moves machines by dragging and saves the order to the database.
 */
export function SectionSidebar({ section, yieldChart, yieldTarget = 100 - DEFAULT_YIELD_LIMITS.warnFailPct, yieldLimits = DEFAULT_YIELD_LIMITS, machineCounts, counts, order, onOrderSaved, video, onVideoChange, sectionVideo, onSectionVideoChange, panoramaPoints, onPanoramaPointsChange, onViewPanorama, onClose, robots, onSelect, activeId, className, readOnly }: SectionSidebarProps) {
  const type = ROOM_LAYOUT.find((m) => m.id === section.machineIds[0])?.type;
  // Order being edited; null when not editing.
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
          Back
        </Button>
      }
    >
      {type && <MachineVideoPanel type={type} sectionLabel={section.label} video={video} onChange={onVideoChange} readOnly={readOnly} />}
      <div className="mt-5">
        <MachineVideoPanel type={section.id} sectionLabel={section.label} video={sectionVideo} onChange={onSectionVideoChange} readOnly={readOnly} />
      </div>
      {SHOW_360_PANEL && (
        <div className="mt-5">
          <SectionPanoramaPanel sectionId={section.id} points={panoramaPoints} onChange={onPanoramaPointsChange} onView={onViewPanorama} readOnly={readOnly} />
        </div>
      )}
      {yieldChart && <YieldChart data={yieldChart} target={yieldTarget} limits={yieldLimits} />}
      <section className="mt-5 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-baseline gap-2 text-sm font-medium">
            Machines
            {counts && (
              <span className="text-sm font-bold text-foreground tabular-nums">
                {counts.machines} Machine{counts.machines === 1 ? "" : "s"} · {counts.robots} Robot{counts.robots === 1 ? "" : "s"}
              </span>
            )}
          </h3>
          {!readOnly && !draft && order.length > 1 && (
            <Button variant="ghost" size="sm" onClick={() => setDraft(order)}>
              Edit order
            </Button>
          )}
        </div>

        {draft ? (
          <>
            <p className="text-xs text-muted">Drag a machine to move it.</p>
            <SortableList
              items={draft}
              getKey={(id) => id}
              getLabel={(id) => id}
              onReorder={setDraft}
              disabled={saving}
              itemClassName="rounded-control bg-surface-3/60 py-2 pr-3 pl-2"
              renderItem={(id, index) => (
                <span className="min-w-0 flex-1 text-sm font-medium">
                  <MachineLabel n={index + 1} machineId={id} robot={robots.get(id)} />
                </span>
              )}
            />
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
          <>
            {/* Column headings, padded like SidebarItem (px-3) and sized like its trailing slots so they line up. */}
            <div className="flex items-center justify-between gap-3 px-3 text-[10px] tracking-wider text-muted" aria-hidden>
              <span>MACHINE</span>
              <span className="flex items-center gap-1">
                <span className="w-9 text-center">STATUS</span>
                <span className="w-11 text-right">TOTAL</span>
                <span className="w-24 text-right">
                  <span className="text-success-light">PASS</span> / <span className="text-danger">FAIL</span>
                </span>
                <span className="w-11 text-right">YIELD</span>
              </span>
            </div>
            {order.map((id, index) => {
              const robot = robots.get(id);
              const on = robot?.robotPower === true;
              const counts = machineCounts?.[id];
              return (
                <SidebarItem
                  key={id}
                  label={<MachineLabel n={index + 1} machineId={id} robot={robot} />}
                  active={activeId === id}
                  onClick={() => onSelect(id)}
                  trailing={
                    <span className="flex items-center gap-1">
                      <span className="flex w-9 justify-center">
                        <Badge tone={on ? "brand" : "danger"}>{on ? "ON" : "OFF"}</Badge>
                      </span>
                      <span className="w-11 text-right text-xs font-semibold tabular-nums">{formatCount((counts?.pass ?? 0) + (counts?.fail ?? 0))}</span>
                      {/* PASS / FAIL in one column; w-24 fits "12,345 / 1,234". */}
                      <span className="w-24 text-right text-xs font-semibold whitespace-nowrap tabular-nums">
                        <span className="text-success-light">{formatCount(counts?.pass ?? 0)}</span>
                        <span className="text-muted"> / </span>
                        <span className="text-danger">{formatCount(counts?.fail ?? 0)}</span>
                      </span>
                      <YieldPercent counts={counts} limits={yieldLimits} />
                    </span>
                  }
                />
              );
            })}
          </>
        )}
      </section>
    </Sidebar>
  );
}
