"use client";

import { useEffect, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { oklch, oklchCss } from "@/app/lib/color";
import type { LampColor, MachineParts } from "./parts";

type MachineViewerProps = {
  /** Builds the machine. Pass a stable (module-level) function. */
  create: () => MachineParts;
  /** Run the machine's motion (robots, rotary table, feeders). */
  animate?: boolean;
  /** Slowly orbit the camera until the user drags. */
  autoRotate?: boolean;
  /**
   * Screen saver: after this many ms with no input anywhere on the page (pointer, wheel, keys), the camera
   * slowly orbits until the next input; in the "iso" view it then flies back to the default pose. Unset or 0 = off.
   */
  idleRotateMs?: number;
  /** Height of the 3D view in px, or "fill" to take the parent's full width and height. */
  height?: number | "fill";
  /** Closest camera distance as a fraction of the model's radius (small = can zoom right in). */
  minZoom?: number;
  /** Starting camera distance as a multiple of the model's radius (smaller = closer). */
  viewDistance?: number;
  /**
   * Called with a machine's id when the user clicks it (objects tagged `userData.kind === "machine"`),
   * or with null when they click empty space. Dragging to orbit never selects.
   */
  onSelect?: (id: string | null) => void;
  /** Machine id to outline. */
  selectedId?: string | null;
  /** Direction from the model centre to the starting camera (x, y, z); a higher y looks more from above. */
  cameraDirection?: readonly [number, number, number];
  /** Slide the model on screen by a fraction of the view's width / height: [right, up] (negative = left / down). */
  viewShift?: readonly [number, number];
  /** Extra floor margin (world units) added on every side of a hovered machine's footprint fill. */
  hoverPad?: number;
  /** Labels floating over machines' heads, keyed by machine id. Machines without an entry show none. */
  badges?: Record<string, ReactNode>;
  /**
   * Coloured floor highlights drawn round groups of machines. A zone's id can also be a key of
   * `badges`, which then floats over the zone. Pass a stable (module-level) array.
   */
  zones?: readonly { id: string; machineIds: readonly string[]; color: string }[];
  /** Ids of zones to flag as having a problem: their floor highlight turns warning yellow. */
  zoneAlerts?: readonly string[];
  /** Floor margin (world units) between a zone's machines and its highlight edge. */
  zonePad?: number;
  /** Show the zones' floor tint and outline (they still shape badges and the hover fill's limits). */
  showZones?: boolean;
  /**
   * Camera mode: "free" orbits as the user drags; "iso" and "top" fly to the isometric (the
   * cameraDirection) or the tilted bird's-eye view and lock rotation (zoom and pan still work).
   */
  view?: "iso" | "top" | "free";
  /** Lock rotation in the "iso" and "top" views (default). Off: those views only set the starting pose and dragging still orbits. */
  lockRotation?: boolean;
  /** Which stack-light lamp to light per machine id. A machine without an entry lights red. */
  lamps?: Record<string, LampColor | undefined>;
  /** Ids of machines that are off: the floor under each turns red and the machine stops moving. */
  offIds?: readonly string[];
  /** Zone id the camera is zoomed in on (null = whole model). The camera keeps the current `view`. */
  focusZoneId?: string | null;
  /** Machine id the camera is zoomed in on; takes precedence over `focusZoneId` (null = back to the zone / whole model). */
  focusMachineId?: string | null;
  /**
   * Called with a zone's id when the user clicks its floor highlight or its badge, or with null when they
   * click empty floor outside every zone. Set `focusZoneId` from it to zoom in.
   */
  onZoneSelect?: (id: string | null) => void;
  /** Called once the first frame has been drawn (e.g. to swap out a placeholder picture without a blank flash). */
  onReady?: () => void;
  className?: string;
};

/** Outline of the selected machine's floor fill: black, which stands out on the room's light floor in either theme. */
const SELECTED_FRAME_COLOR = oklch(0, 0, 0);
/** Its line width in CSS px, the same at any zoom. */
const SELECTED_FRAME_WIDTH = 3;
// A hex string, not a literal `oklch(...)` CSS value: this feeds the same zone materials as the floor-plan
// colors, which three.js's `Color.set`/`setStyle` can't parse directly — see app/lib/color.ts.
/** Floor highlight colour of a zone that has a problem. */
const ZONE_ALERT_COLOR = oklchCss(0.8464, 0.1693, 84.9);
/** Floor tint opacity of a zone, and the darker value while the pointer is over it. */
const ZONE_OPACITY = 0.22;
const ZONE_HOVER_OPACITY = 0.5;
/** Floor tint opacity of the selected (zoomed-in) zone: darker than hover. */
const ZONE_SELECTED_OPACITY = 0.7;
const LAMP_GLOW = { green: oklch(0.7967, 0.2107, 149.1), amber: oklch(0.8131, 0.165, 75), red: oklch(0.6542, 0.2321, 28.7) } as const;

/** Lights or darkens the tagged stack-light lamps (see markLamp) of every machine in the scene. */
function applyLamps(scene: THREE.Object3D, lamps: Record<string, LampColor | undefined>) {
  scene.traverse((node) => {
    if (node.userData.kind !== "machine") return;
    const litLamp = lamps[node.userData.id as string] ?? "red";
    node.traverse((child) => {
      const lamp = child.userData.lamp as keyof typeof LAMP_GLOW | undefined;
      if (!lamp || !(child instanceof THREE.Mesh)) return;
      // Machines of one type share materials, so give each lamp its own before changing it.
      if (!child.userData.ownMaterial) {
        child.material = (child.material as THREE.MeshStandardMaterial).clone();
        child.userData.ownMaterial = true;
      }
      const mat = child.material as THREE.MeshStandardMaterial;
      const lit = lamp === litLamp;
      mat.color.setHex(LAMP_GLOW[lamp]).multiplyScalar(lit ? 1 : 0.22);
      mat.emissive.setHex(LAMP_GLOW[lamp]);
      mat.emissiveIntensity = lit ? 1.6 : 0;
    });
  });
}

/** Floor colour under a machine that is off. */
const OFF_FLOOR_COLOR = oklch(0.5966, 0.182, 24.5);

/** Pointer travel (px) above which a press counts as a drag, not a click. */
const DEFAULT_CAMERA_DIRECTION = [1, 1.414, 1.5] as const;
const NO_SHIFT = [0, 0] as const;
/** Tilt of the "top" bird's-eye view, in degrees away from straight down. */
const TOP_TILT_DEG = 26;
const CLICK_TOLERANCE = 5;
/** Same for a finger or pen: a tap on a touch screen drifts much more than a mouse click. */
const TAP_TOLERANCE = 20;
/** The room floor (oklch(94.84% 0.005 258.3)) in a darker shade, for the hovered / selected machine. */
const SELECTION_COLOR = oklch(0.7842, 0.0126, 259.8);

export default function MachineViewer({
  create,
  animate = false,
  autoRotate = false,
  idleRotateMs = 0,
  height = 420,
  minZoom = 1.2,
  viewDistance = 3.1,
  onSelect,
  selectedId = null,
  hoverPad = 0,
  cameraDirection = DEFAULT_CAMERA_DIRECTION,
  viewShift = NO_SHIFT,
  badges,
  zones,
  zoneAlerts,
  zonePad = 0.25,
  showZones = true,
  view = "free",
  lockRotation = true,
  lamps,
  offIds,
  focusZoneId = null,
  focusMachineId = null,
  onZoneSelect,
  onReady,
  className,
}: MachineViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);
  // Kept in refs so changing them doesn't rebuild the whole scene.
  const onSelectRef = useRef(onSelect);
  const selectedIdRef = useRef(selectedId);
  const badgeEls = useRef(new Map<string, HTMLDivElement>());
  const highlightRef =useRef<((id: string | null) => void) | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const lampsRef = useRef(lamps);
  const sceneRef = useRef<THREE.Scene | null>(null);
  useEffect(() => {
    lampsRef.current = lamps;
    if (sceneRef.current && lamps) applyLamps(sceneRef.current, lamps);
  }, [lamps]);

  const offRef = useRef(offIds);
  const paintOffRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    offRef.current = offIds;
    paintOffRef.current?.();
  }, [offIds]);

  // Recolours zone highlights in place (no scene rebuild) when a zone gains or loses a problem.
  const alertsRef = useRef(zoneAlerts);
  const recolorZonesRef = useRef<((alerts: readonly string[] | undefined) => void) | null>(null);
  useEffect(() => {
    alertsRef.current = zoneAlerts;
    recolorZonesRef.current?.(zoneAlerts);
  }, [zoneAlerts]);

  const idleRotateRef = useRef(idleRotateMs);
  useEffect(() => {
    idleRotateRef.current = idleRotateMs;
  }, [idleRotateMs]);

  const viewRef = useRef(view);
  const applyViewRef = useRef<((v: "iso" | "top" | "free", instant?: boolean, reframe?: boolean) => void) | null>(null);
  useEffect(() => {
    viewRef.current = view;
    applyViewRef.current?.(view, false, false); // "free" keeps the camera where it is
  }, [view]);

  // Zone focus: fly to frame the zone (or back out to the whole model) in the current view.
  const focusRef = useRef(focusZoneId);
  const onZoneSelectRef = useRef(onZoneSelect);
  /** Darkens a zone's floor tint as if the pointer were over it (null clears); set by the scene effect. */
  const zoneHoverRef = useRef<((id: string | null) => void) | null>(null);
  /** Re-applies the zones' floor tint opacity (focused / hovered / normal); set by the scene effect. */
  const paintZonesRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    onZoneSelectRef.current = onZoneSelect;
  }, [onZoneSelect]);
  useEffect(() => {
    focusRef.current = focusZoneId;
    applyViewRef.current?.(viewRef.current, false, true);
    paintZonesRef.current?.();
  }, [focusZoneId]);
  const focusMachineRef = useRef(focusMachineId);
  useEffect(() => {
    focusMachineRef.current = focusMachineId;
    applyViewRef.current?.(viewRef.current, false, true);
  }, [focusMachineId]);

  const showZonesRef = useRef(showZones);
  const zoneGroupRef = useRef<THREE.Group | null>(null);
  useEffect(() => {
    showZonesRef.current = showZones;
    if (zoneGroupRef.current) zoneGroupRef.current.visible = showZones;
    highlightRef.current?.(selectedIdRef.current);
    paintOffRef.current?.(); // the red floors are clipped to the zones only while those show
  }, [showZones]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    highlightRef.current?.(selectedId);
  }, [selectedId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const machine = create();
    scene.add(machine.object);
    sceneRef.current = scene;
    if (lampsRef.current) applyLamps(scene, lampsRef.current);

    // Fit camera to the model
    const bounds = new THREE.Box3().setFromObject(machine.object);
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = bounds.getSize(new THREE.Vector3()).length() / 2;

    const camera = new THREE.PerspectiveCamera(35, 1, radius * 0.01, radius * 50);
    camera.position.copy(center).add(new THREE.Vector3(...cameraDirection).normalize().multiplyScalar(radius * viewDistance));

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.copy(center);
    controls.minDistance = radius * minZoom;
    controls.maxDistance = radius * 8;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 0.8;
    const stopAutoRotate = () => (controls.autoRotate = false);
    controls.addEventListener("start", stopAutoRotate);

    // Camera presets: fly to the iso / bird's-eye pose, lock rotation there; "free" gives rotation back.
    const isoDir = new THREE.Vector3(...cameraDirection).normalize();
    const topTilt = THREE.MathUtils.degToRad(TOP_TILT_DEG);
    const topDir = new THREE.Vector3(0, Math.cos(topTilt), Math.sin(topTilt));
    // The flight orbits the model (angle, tilt and distance eased together) rather than sliding in a
    // straight line, which would cut through the room and whip round near the overhead pose.
    let fly: { from: THREE.Spherical; to: THREE.Spherical; fromTarget: THREE.Vector3; toTarget: THREE.Vector3; start: number } | null = null;
    const FLY_MS = 1000;
    const flyPos = new THREE.Spherical();
    const flyOffset = new THREE.Vector3();
    // Zone floor boxes (filled in below, once the machines are known); the focus view frames one of them.
    const zoneBoxes = new Map<string, THREE.Box3>();
    /** Where the camera looks and how far away it sits to show the focused zone (or the whole model). */
    const frameFor = (zoneId: string | null) => {
      // A focused machine wins over the zone; the machine is given a little more margin than a zone.
      const focusMachine = focusMachineRef.current ? machines.get(focusMachineRef.current) : undefined;
      const box = focusMachine ? new THREE.Box3().setFromObject(focusMachine) : zoneId ? zoneBoxes.get(zoneId) : undefined;
      if (!box) return { target: center, dist: radius * viewDistance };
      const r = box.getSize(new THREE.Vector3()).length() / 2;
      const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
      const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
      const margin = focusMachine ? 1.3 : 1.05;
      return { target: box.getCenter(new THREE.Vector3()), dist: Math.max((r / Math.sin(Math.min(vHalf, hHalf))) * margin, controls.minDistance) };
    };
    const applyView = (v: "iso" | "top" | "free", instant = false, reframe = true) => {
      controls.enableRotate = v === "free" || !lockRotation;
      if (v === "free" && !reframe) {
        fly = null;
        return;
      }
      controls.autoRotate = false;
      const { target, dist } = frameFor(focusRef.current);
      // iso / top use their preset direction; free keeps the way the camera is already looking.
      const dir = v === "free" ? camera.position.clone().sub(controls.target).normalize() : v === "top" ? topDir : isoDir;
      const to = new THREE.Spherical().setFromVector3(dir.clone().multiplyScalar(dist));
      if (instant) {
        camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(to));
        controls.target.copy(target);
        fly = null;
      } else {
        const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
        // Turn the short way round.
        const dTheta = Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta));
        to.theta = from.theta + dTheta;
        fly = { from, to, fromTarget: controls.target.clone(), toTarget: target.clone(), start: performance.now() };
      }
    };

    // Screen saver (idleRotateMs): any input on the page resets the idle clock and stops the idle orbit.
    // In the "iso" view, when the user comes back from the orbit the camera flies to the default isometric pose
    // (keeping the focused zone / machine). "free" and "top" stay where the orbit stopped.
    let lastInput = performance.now();
    let idleSpinning = false;
    const onInput = () => {
      lastInput = performance.now();
      if (!idleSpinning) return;
      idleSpinning = false;
      controls.autoRotate = false;
      if (viewRef.current !== "iso") return;
      // Use up the orbit's damping momentum now, or it would carry the camera past the default pose.
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = true;
      applyView("iso");
    };
    const inputEvents = ["pointerdown", "pointermove", "wheel", "keydown"] as const;
    inputEvents.forEach((type) => window.addEventListener(type, onInput, { passive: true }));

    scene.add(new THREE.HemisphereLight(oklch(1, 0, 0), oklch(0.7731, 0.0168, 253.9), 1.6));
    const sun = new THREE.DirectionalLight(oklch(1, 0, 0), 1.6);
    sun.position.set(center.x + radius * 2, radius * 4, center.z + radius * 3);
    sun.target.position.copy(center);
    scene.add(sun, sun.target);

    // Click-to-select: machines are the objects tagged userData.kind === "machine".
    const machines = new Map<string, THREE.Object3D>();
    machine.object.traverse((child) => {
      if (child.userData.kind === "machine" && typeof child.userData.id === "string") machines.set(child.userData.id, child);
    });
    // Floor fill (brand colour) over a machine's footprint, used for both hover and selection.
    const fillMat = new THREE.MeshBasicMaterial({ color: SELECTION_COLOR, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const fillGeo = new THREE.PlaneGeometry(1, 1);
    const makeFill = () => {
      const m = new THREE.Mesh(fillGeo, fillMat.clone()); // own material: each fill takes its section's colour
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 1;
      m.visible = false;
      scene.add(m);
      return m;
    };
    const footprints = new Map<string, THREE.Box3>();
    const zoneOfMachine = new Map<string, THREE.Box3>();
    /** Darker shade of each machine's section colour. */
    const zoneShade = new Map<string, THREE.Color>();
    const placeFill = (fill: THREE.Mesh, id: string | null) => {
      const target = id ? machines.get(id) : undefined;
      fill.visible = !!target;
      if (!target || !id) return false;
      let box = footprints.get(id);
      if (!box) footprints.set(id, (box = new THREE.Box3().setFromObject(target)));
      const size = box.getSize(new THREE.Vector3());
      const c = box.getCenter(new THREE.Vector3());
      let x0 = c.x - size.x / 2 - hoverPad;
      let x1 = c.x + size.x / 2 + hoverPad;
      let z0 = c.z - size.z / 2 - hoverPad;
      let z1 = c.z + size.z / 2 + hoverPad;
      // Stay inside the machine's section outline.
      const zb = showZonesRef.current ? zoneOfMachine.get(id) : undefined;
      (fill.material as THREE.MeshBasicMaterial).color.set(offRef.current?.includes(id) ? OFF_FLOOR_COLOR : (zb && zoneShade.get(id)) || SELECTION_COLOR);
      if (zb) {
        x0 = Math.max(x0, zb.min.x);
        x1 = Math.min(x1, zb.max.x);
        z0 = Math.max(z0, zb.min.z);
        z1 = Math.min(z1, zb.max.z);
      }
      fill.scale.set(x1 - x0, z1 - z0, 1);
      fill.position.set((x0 + x1) / 2, 0.004, (z0 + z1) / 2);
      return true;
    };
    // Zones: a tinted floor rectangle with a dashed outline round each group of machines.
    const zoneDisposables: { dispose(): void }[] = [];
    const zoneStyles: { id: string; base: string; machineIds: readonly string[]; fill: THREE.MeshBasicMaterial; line: THREE.LineBasicMaterial }[] = [];
    const zoneGroup = new THREE.Group();
    zoneGroup.visible = showZonesRef.current;
    zoneGroupRef.current = zoneGroup;
    scene.add(zoneGroup);
    for (const zone of zones ?? []) {
      const box = new THREE.Box3();
      for (const id of zone.machineIds) {
        const m = machines.get(id);
        if (m) box.expandByObject(m);
      }
      if (box.isEmpty()) continue;
      box.min.x -= zonePad;
      box.min.z -= zonePad;
      box.max.x += zonePad;
      box.max.z += zonePad;
      zoneBoxes.set(zone.id, box);
      const shade = new THREE.Color(zone.color).multiplyScalar(0.6);
      for (const id of zone.machineIds) {
        zoneOfMachine.set(id, box);
        zoneShade.set(id, shade);
      }
      const w = box.max.x - box.min.x;
      const d = box.max.z - box.min.z;
      const cx = (box.min.x + box.max.x) / 2;
      const cz = (box.min.z + box.max.z) / 2;
      const fillM = new THREE.MeshBasicMaterial({ color: zone.color, transparent: true, opacity: ZONE_OPACITY, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), fillM);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(cx, 0.003, cz);
      plane.renderOrder = 0;
      const y = 0.005;
      const loop = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(box.min.x, y, box.min.z),
          new THREE.Vector3(box.max.x, y, box.min.z),
          new THREE.Vector3(box.max.x, y, box.max.z),
          new THREE.Vector3(box.min.x, y, box.max.z),
        ]),
        new THREE.LineBasicMaterial({ color: zone.color }),
      );
      zoneStyles.push({ id: zone.id, base: zone.color, machineIds: zone.machineIds, fill: fillM, line: loop.material as THREE.LineBasicMaterial });
      zoneGroup.add(plane, loop);
      zoneDisposables.push(plane.geometry, fillM, loop.geometry, loop.material as THREE.Material);
    }
    recolorZonesRef.current = (alerts) => {
      for (const z of zoneStyles) {
        const color = alerts?.includes(z.id) ? ZONE_ALERT_COLOR : z.base;
        z.fill.color.set(color);
        z.line.color.set(color);
        const shade = new THREE.Color(color).multiplyScalar(0.6);
        for (const id of z.machineIds) zoneShade.set(id, shade);
      }
    };
    recolorZonesRef.current(alertsRef.current);

    const selectFill = makeFill();
    // Frame round the selected machine: the outline of its floor fill (a unit square, scaled like the fill),
    // drawn on the floor just above it. Fat lines keep the same pixel width at any zoom (plain WebGL lines are 1 px).
    const frameGeo = new LineSegmentsGeometry().setPositions([
      -0.5, -0.5, 0, 0.5, -0.5, 0,
      0.5, -0.5, 0, 0.5, 0.5, 0,
      0.5, 0.5, 0, -0.5, 0.5, 0,
      -0.5, 0.5, 0, -0.5, -0.5, 0,
    ]);
    // transparent: drawn in the same pass as the see-through fill and after it (renderOrder), so the fill
    // can't tint the line.
    const frameMat = new LineMaterial({ color: SELECTED_FRAME_COLOR, linewidth: SELECTED_FRAME_WIDTH, transparent: true });
    const selectFrame = new LineSegments2(frameGeo, frameMat);
    selectFrame.rotation.x = -Math.PI / 2;
    selectFrame.renderOrder = 2;
    selectFrame.visible = false;
    scene.add(selectFrame);
    const highlight = (id: string | null) => {
      selectFrame.visible = placeFill(selectFill, id);
      selectFrame.scale.copy(selectFill.scale);
      selectFrame.position.copy(selectFill.position).setY(0.006);
    };
    highlightRef.current = highlight;
    highlight(selectedIdRef.current);

    const baseFill = makeFill();
    let hoveredId: string | null = null;
    // Red floor under every machine that is off: one fill per machine, made up front and shown as needed.
    const offFills = new Map([...machines.keys()].map((id) => [id, makeFill()]));
    const paintOff = () => {
      offFills.forEach((fill, id) => {
        if (placeFill(fill, offRef.current?.includes(id) ? id : null)) fill.position.y = 0.0035; // under hover / selection
      });
      highlight(selectedIdRef.current);
      placeFill(baseFill, hoveredId);
    };
    paintOffRef.current = paintOff;
    paintOff();
    const setHover = (id: string | null) => {
      if (id === hoveredId) return;
      hoveredId = id;
      renderer.domElement.style.cursor = placeFill(baseFill, id) ? "pointer" : "";
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const pickMachine = (e: PointerEvent): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      for (const hit of raycaster.intersectObject(machine.object, true)) {
        let o: THREE.Object3D | null = hit.object;
        while (o && o.userData.kind !== "machine") o = o.parent;
        if (o) return o.userData.id;
      }
      return null;
    };
    // Zone under the pointer ray's hit on the floor (smallest box wins when zones overlap). Call right after pickMachine.
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const floorHit = new THREE.Vector3();
    const zoneAtPointer = (): string | null => {
      if (!showZonesRef.current || !raycaster.ray.intersectPlane(floorPlane, floorHit)) return null;
      let best: string | null = null;
      let bestArea = Infinity;
      zoneBoxes.forEach((box, id) => {
        if (floorHit.x < box.min.x || floorHit.x > box.max.x || floorHit.z < box.min.z || floorHit.z > box.max.z) return;
        const area = (box.max.x - box.min.x) * (box.max.z - box.min.z);
        if (area < bestArea) [best, bestArea] = [id, area];
      });
      return best;
    };
    // Hovered zone: its floor tint gets darker.
    let hoveredZone: string | null = null;
    // The focused (selected) zone is darkest, then the hovered one, then the rest.
    const paintZones = () => {
      for (const z of zoneStyles) z.fill.opacity = z.id === focusRef.current ? ZONE_SELECTED_OPACITY : z.id === hoveredZone ? ZONE_HOVER_OPACITY : ZONE_OPACITY;
    };
    paintZones();
    paintZonesRef.current = paintZones;
    const setZoneHover = (zoneId: string | null) => {
      if (zoneId === hoveredZone) return;
      hoveredZone = zoneId;
      paintZones();
    };
    zoneHoverRef.current = (zoneId) => setZoneHover(showZonesRef.current ? zoneId : null); // used by the zone badges
    const onPointerMove = (e: PointerEvent) => {
      if (machines.size === 0 || e.buttons) {
        setZoneHover(null);
        return setHover(null); // no hover while orbiting
      }
      const id = pickMachine(e);
      setHover(id);
      // Over a machine the zone is the machine's own; over bare floor it is the zone under the pointer.
      const zoneId = id ? (zoneStyles.find((z) => z.machineIds.includes(id))?.id ?? null) : zoneAtPointer();
      setZoneHover(showZonesRef.current ? zoneId : null);
      if (!id && onZoneSelectRef.current) renderer.domElement.style.cursor = zoneId ? "pointer" : "";
    };
    const onPointerLeave = (e: PointerEvent) => {
      setHover(null);
      // Moving onto a zone badge: React fires the badge's onPointerEnter (from pointerout) before this
      // pointerleave, so leave the zone hover to the badge instead of clearing what it just set.
      if (e.relatedTarget instanceof Node && container.contains(e.relatedTarget)) return;
      setZoneHover(null);
    };
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);

    // A tap / click is one primary pointer that goes down and up without moving far. A second finger
    // (pinch / two-finger pan) or a cancelled touch is never a tap.
    let down: { id: number; x: number; y: number; tolerance: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      down = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY, tolerance: e.pointerType === "mouse" ? CLICK_TOLERANCE : TAP_TOLERANCE } : null;
    };
    const onPointerCancel = () => (down = null);
    const onPointerUp = (e: PointerEvent) => {
      const start = down;
      down = null;
      if (!start || start.id !== e.pointerId || machines.size === 0 || (!onSelectRef.current && !onZoneSelectRef.current)) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > start.tolerance) return; // it was a drag
      const id = pickMachine(e);
      onSelectRef.current?.(id);
      // A click on a machine only selects it; a click on bare zone floor zooms to that zone; elsewhere zooms back out.
      if (!id) onZoneSelectRef.current?.(zoneAtPointer());
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerCancel);

    // Transparent double-sided materials (glass, walls, floor tints) are drawn in one pass. Otherwise three.js
    // draws each of them twice, flipping `side` and flagging needsUpdate on every draw — hundreds of shader
    // program lookups (and megabytes of garbage) a frame, which made the room stutter.
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true;
    });

    const resize = () => {
      const width = container.clientWidth || 1;
      const h = height === "fill" ? container.clientHeight || 1 : height;
      renderer.setSize(width, h);
      frameMat.resolution.set(width, h); // fat-line widths are in px of this size
      camera.aspect = width / h;
      if (viewShift[0] || viewShift[1]) camera.setViewOffset(width, h, -viewShift[0] * width, viewShift[1] * h, width, h);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    // Start in the chosen view (and zone), now that the zones and the aspect ratio are known.
    applyViewRef.current = applyView;
    applyView(viewRef.current, true);

    let start: number | undefined;
    let frame = 0;
    let drawn = false;
    // Badges: HTML labels pinned to the top centre of each machine, re-projected every frame.
    const heads = new Map<string, THREE.Vector3>();
    const projected = new THREE.Vector3();
    const placeBadges = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      badgeEls.current.forEach((el, id) => {
        const target = machines.get(id);
        const zoneBox = zoneBoxes.get(id);
        if (!target && !zoneBox) {
          el.style.visibility = "hidden";
          return;
        }
        let head = heads.get(id);
        if (!head) {
          const box = zoneBox ?? new THREE.Box3().setFromObject(target!);
          heads.set(id, (head = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y + radius * 0.01, (box.min.z + box.max.z) / 2)));
        }
        projected.copy(head).project(camera);
        if (projected.z > 1) {
          el.style.visibility = "hidden";
          return;
        }
        el.style.visibility = "visible";
        el.style.transform = `translate(${((projected.x + 1) / 2) * w}px, ${((1 - projected.y) / 2) * h}px) translate(-50%, -100%)`;
      });
    };

    const loop = (now: number) => {
      start ??= now;
      if (animate) machine.update?.((now - start) / 1000, offRef.current);
      if (fly) {
        const k = Math.min(1, (performance.now() - fly.start) / FLY_MS);
        const e = k * k * k * (k * (k * 6 - 15) + 10); // smootherstep: gentle start and stop
        flyPos.set(
          THREE.MathUtils.lerp(fly.from.radius, fly.to.radius, e),
          THREE.MathUtils.lerp(fly.from.phi, fly.to.phi, e),
          THREE.MathUtils.lerp(fly.from.theta, fly.to.theta, e),
        );
        controls.target.lerpVectors(fly.fromTarget, fly.toTarget, e);
        camera.position.copy(controls.target).add(flyOffset.setFromSpherical(flyPos));
        if (k >= 1) fly = null;
      }
      const idle = idleRotateRef.current > 0 && !fly && now - lastInput >= idleRotateRef.current;
      if (idle) controls.autoRotate = true;
      else if (idleSpinning) controls.autoRotate = false;
      idleSpinning = idle;
      controls.update();
      renderer.render(scene, camera);
      placeBadges();
      if (!drawn) {
        drawn = true;
        onReadyRef.current?.();
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      highlightRef.current = null;
      paintOffRef.current = null;
      sceneRef.current = null;
      applyViewRef.current = null;
      zoneGroupRef.current = null;
      recolorZonesRef.current = null;
      zoneHoverRef.current = null;
      paintZonesRef.current = null;
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerCancel);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      fillGeo.dispose();
      fillMat.dispose();
      frameGeo.dispose();
      frameMat.dispose();
      zoneDisposables.forEach((d) => d.dispose());
      controls.removeEventListener("start", stopAutoRotate);
      inputEvents.forEach((type) => window.removeEventListener(type, onInput));
      controls.dispose();
      const materials = new Set<THREE.Material>();
      scene.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          (Array.isArray(child.material) ? child.material : [child.material]).forEach((mat) => materials.add(mat));
        }
      });
      materials.forEach((mat) => mat.dispose());
      renderer.dispose();
      renderer.forceContextLoss(); // free the WebGL context now (browsers cap how many can be open)
      renderer.domElement.remove();
    };
  }, [create, animate, autoRotate, height, minZoom, viewDistance, hoverPad, cameraDirection, viewShift, zones, zonePad, lockRotation]);

  return (
    <div ref={containerRef} className={className} style={{ position: "relative", overflow: "hidden", width: "100%", height: height === "fill" ? "100%" : height }}>
      {badges &&
        Object.entries(badges).map(([id, node]) => (
          <div
            key={id}
            ref={(el) => {
              if (el) badgeEls.current.set(id, el);
              else badgeEls.current.delete(id);
            }}
            // A zone's badge is a button that zooms to the zone; machine badges stay click-through.
            onClick={onZoneSelect && zones?.some((z) => z.id === id) ? () => onZoneSelect(id) : undefined}
            onPointerEnter={zones?.some((z) => z.id === id) ? () => zoneHoverRef.current?.(id) : undefined}
            onPointerLeave={zones?.some((z) => z.id === id) ? () => zoneHoverRef.current?.(null) : undefined}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              visibility: "hidden",
              pointerEvents: onZoneSelect && zones?.some((z) => z.id === id) ? "auto" : "none",
              cursor: onZoneSelect && zones?.some((z) => z.id === id) ? "pointer" : undefined,
              willChange: "transform",
              zIndex: id === selectedId ? 1 : undefined, // its popup stays above the other labels
            }}
          >
            {node}
          </div>
        ))}
    </div>
  );
}
