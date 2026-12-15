"use client";

import type { ReactNode } from "react";
import type { LampColor } from "../machine/parts";
import MachineViewer from "../machine/MachineViewer";
import { ROOM_SECTIONS } from "./floorPlan";
import { createRoom, ROOM, ROOM_LAYOUT, ROOM_NAME } from "./model";

/** Room info for client components (server components import from ./floorPlan instead). */
export const robotRoom = {
  name: ROOM_NAME,
  room: ROOM,
  layout: ROOM_LAYOUT,
  create: createRoom,
};

/** Starting view: more from above than the default, so the floor opens up. */
const ROOM_CAMERA = [1, 1.5, 1] as const;

/** Slide the room up the screen by this fraction of the view height. */
const ROOM_SHIFT = [0, 0.08] as const;

type Props = {
  /** Fixed height in px; ignored when `fill` is set. */
  height?: number;
  /** Fill the parent element's width and height. */
  fill?: boolean;
  autoRotate?: boolean;
  /** Screen saver: orbit the camera after this many ms without input (see MachineViewer). */
  idleRotateMs?: number;
  /** Run the robots' work cycles (on by default). */
  animate?: boolean;
  /** Called with the clicked machine's id (ROOM_LAYOUT id), or null for empty space. */
  onSelect?: (id: string | null) => void;
  /** Machine id to outline. */
  selectedId?: string | null;
  /** Labels shown over a machine (keyed by machine id) or a section (keyed by ROOM_SECTIONS id). */
  badges?: Record<string, ReactNode>;
  /** Show each section's floor highlight (on by default). */
  showZones?: boolean;
  /** Camera mode (see MachineViewer). */
  view?: "iso" | "top" | "free";
  /** Lock rotation in the iso / top views (default); off lets the user orbit in every view. */
  lockRotation?: boolean;
  /** Ids of sections with a problem; their floor highlight turns yellow. */
  zoneAlerts?: readonly string[];
  /** Ids of machines that are off; the floor under each turns red. */
  offIds?: readonly string[];
  /** Lamp to light per machine id (see MachineViewer). */
  lamps?: Record<string, LampColor | undefined>;
  /** Section (ROOM_SECTIONS id) the camera is zoomed in on; null = whole room. */
  focusZoneId?: string | null;
  /** Machine id (ROOM_LAYOUT id) the camera is zoomed in on; overrides focusZoneId. */
  focusMachineId?: string | null;
  /** Called with a section id when its floor or badge is clicked, null when empty floor is clicked. */
  onZoneSelect?: (id: string | null) => void;
  className?: string;
};

/** 3D view of the whole robot combined room with every machine in place. */
export default function Room({ height = 640, fill = false, autoRotate = false, idleRotateMs, animate = true, onSelect, selectedId, badges, showZones = true, view, lockRotation, lamps, offIds, zoneAlerts, focusZoneId, focusMachineId, onZoneSelect, className }: Props) {
  return (
    <MachineViewer
      create={createRoom}
      autoRotate={autoRotate}
      idleRotateMs={idleRotateMs}
      animate={animate}
      height={fill ? "fill" : height}
      minZoom={0.15}
      viewDistance={2.9}
      cameraDirection={ROOM_CAMERA}
      viewShift={ROOM_SHIFT}
      hoverPad={ROOM.tile / 4}
      onSelect={onSelect}
      selectedId={selectedId}
      badges={badges}
      zones={ROOM_SECTIONS}
      showZones={showZones}
      view={view}
      lockRotation={lockRotation}
      lamps={lamps}
      offIds={offIds}
      zoneAlerts={zoneAlerts}
      focusZoneId={focusZoneId}
      focusMachineId={focusMachineId}
      onZoneSelect={onZoneSelect}
      className={className}
    />
  );
}
