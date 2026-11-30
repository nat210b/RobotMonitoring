import * as THREE from "three";
import {
  box,
  createBowlFeeder,
  createCabinet,
  createLoopConveyor,
  createMaterials,
  createScara,
  createStackLight,
  cylinder,
  GRIP_AT,
  PALLET_TOP,
  RELEASE_AT,
  ROBOT_CYCLE,
  scaraIK,
  vents,
  workCycle,
  type MachineParts,
  type Materials,
} from "../parts";
import { BRACKET_THICKNESS, createGearTrain, GEAR_HEIGHT, GEAR_RADII, GEAR_SLOTS } from "./gearTrain";

type GearTrain = ReturnType<typeof createGearTrain>;

/**
 * LEFT TRANSMISSION ASSEMBLY cell, modelled from the drawings in
 * app/machine_data/LEFT TRANSMISSION ASSEMBLY/ (front, back, left, right, top, iso).
 *
 * The cell is several units pushed together:
 *   back   – two bowl-feeder tables carrying 6 bowl feeders, one for each gear size of the product
 *   centre – main machine: 5 SCARA robots round a carrier track that two wheels drive (like a tank track)
 *   front  – two tray-magazine towers (HMI on top) with tray cabinets behind them
 *
 * Work (seen from above, the track carries parts from the front round to the left): every cycle the track
 * steps one carrier. The front SCARA takes a bare bracket from the left tray onto it; the left, back-left and
 * back-right ones each pick a pair of gears, fed from the bowls, and mount both in one go; the right one lays the
 * finished part on the right tray, one beside the other until it is full, when it is emptied.
 *
 * Units are metres. Positions come from the top view at ~2 mm per drawing pixel
 * (main deck height ≈ 1.07 × main-body depth, taken from the left view).
 * Axes: +x = right, +y = up, +z = front (operator side).
 */
export const LAYOUT = {
  width: 1.91,
  depth: 2.51,
  deckHeight: 0.95,
  feederTableHeight: 0.71,
  trayCabinetHeight: 1.0,
  magazineHeight: 1.4,
};

const CASTER = 0.1;

/** Top-view drawing pixel → metres (drawing centre at px 922, 645). */
const fromTop = (px: number, py: number) => ({ x: (px - 922) * 0.002, z: (py - 645) * 0.002 });

/** Place a cabinet spanning x0..x1, z0..z1 (metres). */
function placeCabinet(m: Materials, x0: number, x1: number, z0: number, z1: number, height: number) {
  const cab = createCabinet(m, { width: x1 - x0, height, depth: z1 - z0, casterHeight: CASTER });
  cab.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
  return cab;
}

/** Front tray magazine: open aluminium tower with HMI panel and a stack of tray shelves. */
function createTrayMagazine(m: Materials, width: number, depth: number, height: number) {
  const g = new THREE.Group();
  const P = 0.03;
  const x = width / 2 - P / 2;
  const z = depth / 2 - P / 2;
  for (const sx of [-x, x]) for (const sz of [-z, z]) g.add(box(P, height - CASTER, P, m.aluminum, sx, CASTER + (height - CASTER) / 2, sz));
  g.add(box(width, 0.2, depth, m.sheet, 0, CASTER + 0.1, 0)); // base drawer
  g.add(box(width, P, depth, m.aluminum, 0, height - P / 2, 0)); // top cap

  // HMI panel across the top front
  const hmiY = height - 0.15;
  g.add(box(width - 0.04, 0.24, 0.12, m.sheet, 0, hmiY, depth / 2 - 0.06));
  g.add(box(0.2, 0.13, 0.006, m.screen, -width * 0.2, hmiY + 0.01, depth / 2 + 0.003));
  for (let i = 0; i < 3; i++) {
    const button = cylinder(0.018, 0.018, 0.012, i === 0 ? m.pcb : i === 1 ? m.red : m.steel, width * 0.12 + i * 0.06, hmiY - 0.03, depth / 2 + 0.006, 20);
    button.rotation.x = Math.PI / 2;
    g.add(button);
  }

  // Elevator guide columns and tray shelves
  for (const sx of [-1, 1]) g.add(box(0.035, height - 0.6, 0.035, m.aluminum, sx * width * 0.3, CASTER + 0.2 + (height - 0.6) / 2, 0));
  const shelves = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    shelves.add(box(width - 0.1, 0.012, depth - 0.08, m.robotGrey, 0, 0.38 + i * 0.058, 0));
    shelves.add(box(width * 0.5, 0.015, depth * 0.6, m.steel, 0, 0.395 + i * 0.058, 0));
  }
  g.add(shelves);
  return g;
}

/**
 * Top of a tray unit: bare brackets in a grid (left, `brackets` lists them) or empty pocketed trays (right).
 * Its resting surfaces are PARTS_TRAY_TOP / POCKET_TRAY_TOP above the unit's top.
 */
function createTrayTop(m: Materials, train: GearTrain, width: number, depth: number, kind: "parts" | "pockets") {
  const g = new THREE.Group();
  const base = box(width - 0.08, 0.012, depth - 0.1, m.robotGrey, 0, 0.006, 0);
  g.add(base);
  const brackets: THREE.Mesh[] = [];
  if (kind === "parts") {
    base.userData.workpiece = true; // the brackets lie on it
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 6; r++) {
        const bracket = train.bracket();
        bracket.position.set((c - 1.5) * 0.13, PARTS_TRAY_TOP, (r - 2.5) * 0.075);
        brackets.push(bracket);
        g.add(bracket);
      }
    }
  } else {
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 2; r++) {
        const tray = new THREE.Group();
        tray.position.set((c - 1.5) * 0.12, 0.012, (r - 0.5) * 0.28);
        tray.add(box(0.11, 0.025, 0.26, m.disc, 0, 0.0125, 0));
        for (let k = 0; k < 4; k++) tray.add(box(0.012, 0.012, 0.22, m.robotGrey, (k - 1.5) * 0.022, 0.03, 0));
        for (const mesh of tray.children) mesh.userData.workpiece = true; // finished parts are laid on it
        g.add(tray);
      }
    }
  }
  return { object: g, brackets };
}

/** Wheel that drives the carrier track: a slotted disc with a bolted hub, turning on its upright axle. */
function createDriveWheel(m: Materials, radius: number) {
  const g = new THREE.Group();
  g.add(cylinder(radius, radius, 0.02, m.disc, 0, 0.012, 0, 64));
  g.add(cylinder(radius * 0.22, radius * 0.22, 0.012, m.steel, 0, 0.028, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(cylinder(0.006, 0.006, 0.006, m.dark, Math.cos(a) * radius * 0.35, 0.024, Math.sin(a) * radius * 0.35, 10));
  }
  for (let i = 0; i < 3; i++) {
    // A curved slot, made of short straight pieces
    for (let k = -3; k <= 3; k++) {
      const a = (i / 3) * Math.PI * 2 + k * 0.17;
      const slot = box(0.035, 0.002, 0.026, m.dark, Math.cos(a) * radius * 0.65, 0.023, Math.sin(a) * radius * 0.65);
      slot.rotation.y = -a;
      g.add(slot);
    }
  }
  return g;
}

/** Bowl feeders: radius of the ring the gears travel round on, and the bowl floor's height inside the bowl. */
const BOWL_RING = 0.059;
const BOWL_FLOOR = 0.006;

/** Carriers on the track, and the radius of the two wheels inside it. */
const CARRIERS = 12;
const TRACK_HALF = 0.27;
const WHEEL_RADIUS = 0.2;
/** The cell runs its robots and track this much faster than ROBOT_CYCLE (a cycle takes 3 / SPEED seconds). */
const SPEED = 1.5;
/** Where the loader stands the brackets on the track. */
const LOAD_STOP = 4;
/** Stops after the loader's, going the way the track runs. */
const downstream = (stop: number) => (((stop - LOAD_STOP) % CARRIERS) + CARRIERS) % CARRIERS;
/** The track steps one carrier every cycle: when the first step starts and how long each takes (cell time, s). */
const FIRST_STEP = 0.83 * ROBOT_CYCLE;
const STEP_TIME = 0.2 * ROBOT_CYCLE;
/** Steps begun by time `t`. */
const stepsBegun = (t: number) => (t < FIRST_STEP ? 0 : Math.floor((t - FIRST_STEP) / ROBOT_CYCLE) + 1);
/** How far the track has run by time `t`, in carrier spacings. */
function trackPosition(t: number) {
  const n = stepsBegun(t);
  if (!n) return 0;
  const since = t - FIRST_STEP - (n - 1) * ROBOT_CYCLE;
  return n - 1 + THREE.MathUtils.smootherstep(Math.min(since / STEP_TIME, 1), 0, 1);
}

/** Point of a robot's cycle where a new part appears where it picked. */
const RESTOCK_AT = 0.9;
/**
 * Parts are shrunk rather than hidden, so the motion check still sees them when they show. They are marked as
 * animated, so the room keeps each one apart instead of merging those that stay unchanged for a while.
 */
function showPart(part: THREE.Object3D, on: boolean) {
  part.userData.animated = true;
  part.scale.setScalar(on ? 1 : 0.001);
}

/**
 * How each gear reaches the robot that mounts it: a track from its own `bowl` (left to right, 0 – 5), over the
 * points `via` (m, from the machine centre), to that robot's pickup nest.
 */
const GEAR_FEEDS: { bowl: number; via?: { x: number; z: number }[] }[] = [
  { bowl: 1, via: [{ x: -0.43, z: -0.3 }] },
  { bowl: 0, via: [{ x: -0.675, z: -0.05 }, { x: -0.6, z: 0.1 }] },
  { bowl: 3, via: [{ x: 0.1, z: -0.77 }, { x: -0.28, z: -0.77 }] },
  { bowl: 2 },
  { bowl: 5 },
  { bowl: 4 },
];
/** Height of a feed track's top above the deck. */
const FEED_TOP = 0.04;

/** Resting surfaces above the deck: on a gear pickup, and above a tray unit's top on its two kinds of tray. */
const SUPPLY_TOP = 0.06;
const PARTS_TRAY_TOP = 0.012;
const POCKET_TRAY_TOP = 0.048;

/** SCARA heights: tool tip above the deck with the quill up, tool tip below the quill, and the grip gap. */
const TIP_UP = 0.14;
const TOOL_DROP = 0.17;
const GRIP_GAP = 0.006;
/** Quill stroke that brings a part `height` tall in the tool down onto a surface `top` above the deck. */
const strokeTo = (top: number, height: number) => TIP_UP - (top + height + GRIP_GAP);
/** A finished part: the bracket and the gears on it. */
const ASSEMBLY_HEIGHT = BRACKET_THICKNESS + GEAR_HEIGHT;

export function createLeftTransmissionAssembly(): MachineParts {
  const m = createMaterials();
  const root = new THREE.Group();
  const movers: { update: (t: number) => void }[] = [];
  const { deckHeight: deck, feederTableHeight, trayCabinetHeight, magazineHeight } = LAYOUT;
  const train = createGearTrain(m);

  // ── Back: bowl-feeder tables (top view px x 462–1400, y 18–290) ──────────
  const feedBack = fromTop(0, 18).z;
  const feedFront = fromTop(0, 290).z;
  for (const [x0, x1] of [[fromTop(462, 0).x, 0], [0, fromTop(1400, 0).x]]) {
    root.add(placeCabinet(m, x0 + 0.005, x1 - 0.005, feedBack, feedFront, feederTableHeight));
    root.add(vents(m, "-z", [(x0 + x1) / 2, 0.3, feedBack], 6, 4));
  }
  const bowlCentres: [number, number][] = [[575, 200], [680, 130], [845, 130], [995, 130], [1160, 130], [1270, 200]];
  const outlets: { x: number; z: number }[] = [];
  bowlCentres.forEach(([px, py], i) => {
    const { x, z } = fromTop(px, py);
    const bowl = createBowlFeeder(m, 0.1, i * 1.3);
    bowl.object.scale.setScalar(1.25);
    bowl.object.position.set(x, feederTableHeight, z);
    bowl.object.rotation.y = -Math.PI / 2; // outlet track runs toward the main machine (+z)
    // Its own gear size going round the bowl: the smaller the gear, the more of them fit
    const size = GEAR_FEEDS.findIndex((feed) => feed.bowl === i);
    const count = Math.min(14, Math.floor((Math.PI * BOWL_RING) / (GEAR_RADII[size] * 1.15)));
    bowl.parts.clear();
    bowl.parts.position.y = BOWL_FLOOR + GEAR_HEIGHT / 2;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const gear = train.gear(size);
      gear.position.set(Math.cos(a) * BOWL_RING, 0, Math.sin(a) * BOWL_RING);
      gear.rotation.y = k; // lying every which way
      bowl.parts.add(gear);
    }
    root.add(bowl.object);
    movers.push(bowl);
    outlets.push({ x, z: z + 0.23 * 1.25 }); // end of the bowl's linear track (see createBowlFeeder)
  });

  // ── Centre: main machine body (wide back part + narrow front part) ──────
  const wide = { x0: fromTop(573, 0).x, x1: fromTop(1272, 0).x, z0: fromTop(0, 300).z, z1: fromTop(0, 745).z };
  const narrow = { x0: fromTop(768, 0).x, x1: fromTop(1078, 0).x, z0: wide.z1, z1: fromTop(0, 1272).z };
  root.add(placeCabinet(m, wide.x0, wide.x1, wide.z0, wide.z1, deck));
  root.add(placeCabinet(m, narrow.x0, narrow.x1, narrow.z0, narrow.z1, deck));
  // Door handles: front door, and the double doors on the left side (left view)
  root.add(
    box(0.014, 0.16, 0.014, m.steel, narrow.x1 - 0.08, deck * 0.55, narrow.z1 + 0.012),
    box(0.014, 0.16, 0.014, m.steel, wide.x0 - 0.012, deck * 0.55, (wide.z0 + wide.z1) / 2 - 0.03),
    box(0.014, 0.16, 0.014, m.steel, wide.x0 - 0.012, deck * 0.55, (wide.z0 + wide.z1) / 2 + 0.03),
  );

  // ── Front: tray units (top view px x 445–760 and 1085–1400, y 748–1272) ──
  const trayUnits = [
    { x0: fromTop(445, 0).x, x1: fromTop(760, 0).x, kind: "parts" as const },
    { x0: fromTop(1085, 0).x, x1: fromTop(1400, 0).x, kind: "pockets" as const },
  ];
  const unitZ0 = fromTop(0, 748).z;
  const unitZ1 = fromTop(0, 1272).z;
  const magazineDepth = 0.36;
  const [partsTray, pocketTray] = trayUnits.map(({ x0, x1, kind }) => {
    const w = x1 - x0;
    const cx = (x0 + x1) / 2;
    root.add(placeCabinet(m, x0, x1, unitZ0, unitZ1 - magazineDepth, trayCabinetHeight));
    const outer = kind === "parts" ? x0 : x1;
    root.add(vents(m, kind === "parts" ? "-x" : "+x", [outer, 0.3, (unitZ0 + unitZ1 - magazineDepth) / 2], 10, 4));
    const tray = createTrayTop(m, train, w, unitZ1 - magazineDepth - unitZ0, kind);
    tray.object.position.set(cx, trayCabinetHeight, (unitZ0 + unitZ1 - magazineDepth) / 2);
    root.add(tray.object);
    const magazine = createTrayMagazine(m, w, magazineDepth, magazineHeight);
    magazine.position.set(cx, 0, unitZ1 - magazineDepth / 2);
    root.add(magazine);
    // Stack light on top of the first (left) tray magazine
    if (kind === "parts") root.add(createStackLight(m, x0 + 0.07, magazineHeight, unitZ1 - magazineDepth + 0.07));
    return tray;
  });
  const trayHeight = trayCabinetHeight - deck;

  // ── Centre: the carrier track and the two wheels that drive it ───────────
  const wheelBack = fromTop(920, 445);
  const wheelFront = fromTop(920, 715);
  const loop = createLoopConveyor(m, { halfWidth: TRACK_HALF, zBack: wheelBack.z - TRACK_HALF, zFront: wheelFront.z + TRACK_HALF, carriers: CARRIERS });
  loop.object.position.set(0, deck, 0);
  root.add(loop.object);
  const wheels = [wheelBack, wheelFront].map(({ x, z }) => {
    const wheel = createDriveWheel(m, WHEEL_RADIUS);
    wheel.position.set(x, deck, z);
    root.add(wheel);
    return wheel;
  });
  const onCarriers = loop.carriers.map((carrier) => {
    const part = train.assembly();
    part.object.position.y = PALLET_TOP;
    part.object.rotation.y = -Math.PI / 2; // the bracket lies along the track
    carrier.add(part.object);
    return part;
  });

  // ── Five SCARA robots ────────────────────────────────────────────────────
  // Sized from the top view (base J1, elbow J2 and quill, in drawing px). Each works on the carrier standing at
  // `stop`: the front one loads a bare bracket, three mount a pair of gears (`gears`) picked from the `nest`
  // beside them, and the right one unloads. `offset` is where in the cycle each starts: all of them are clear of
  // the track when it steps; the loader arrives with its bracket just as an empty carrier stops, and the unloader
  // picks as a finished one does.
  type Role = { load: true } | { gears: [number, number]; nest: { x: number; z: number } } | { unload: true };
  const scaras: { base: [number, number]; elbow: [number, number]; quill: [number, number]; stop: number; offset: number; role: Role }[] = [
    { base: [922, 1010], elbow: [805, 882], quill: [944, 827], stop: LOAD_STOP, offset: 0.63, role: { load: true } }, // front
    { base: [632, 560], elbow: [655, 760], quill: [778, 677], stop: 6, offset: 0.05, role: { gears: [0, 1], nest: { x: -0.46, z: 0.12 } } }, // middle-left
    { base: [650, 449], elbow: [780, 345], quill: [782, 477], stop: 8, offset: 0.1, role: { gears: [2, 3], nest: { x: -0.34, z: -0.65 } } }, // top-left
    { base: [1192, 449], elbow: [1075, 315], quill: [1019, 449], stop: 1, offset: 0.15, role: { gears: [4, 5], nest: { x: 0.46, z: -0.635 } } }, // top-right
    { base: [1192, 630], elbow: [1210, 832], quill: [1075, 760], stop: 3, offset: 1.05, role: { unload: true } }, // middle-right
  ];
  type XZ = { x: number; z: number };
  /** A spot a tool visits: where, and the way the part there is turned. */
  type Spot = XZ & { turn: number };
  const yaw = (from: XZ, to: XZ) => Math.atan2(-(to.z - from.z), to.x - from.x);
  const dist = (a: XZ, b: XZ) => Math.hypot(b.x - a.x, b.z - a.z);
  const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

  // Where the loader takes brackets from
  const nearLoader = fromTop(700, 940);
  const trayAt = (o: THREE.Object3D) => ({ x: o.position.x + partsTray.object.position.x, z: o.position.z + partsTray.object.position.z });
  const stock = partsTray.brackets.reduce((best, b) => (dist(trayAt(b), nearLoader) < dist(trayAt(best), nearLoader) ? b : best));
  const stockSpot: Spot = { ...trayAt(stock), turn: 0 };

  // Where the unloader lays finished parts: the back pocket tray (the front one is out of its reach), upright
  // along the lanes, two across and two along each of the four. Listed in the order they are filled.
  const slots: Spot[] = [-1.5, -0.5, 0.5, 1.5].flatMap((lane) =>
    [-0.065, 0.065].flatMap((along) =>
      [-0.026, 0.026].map((across) => ({
        x: pocketTray.object.position.x + lane * 0.12 + across - 0.004, // the part reaches 4 mm further to this side
        z: pocketTray.object.position.z - 0.14 + along,
        turn: Math.PI / 2, // the bracket runs front to back, as in its photo
      })),
    ),
  );
  const finished = slots.map((slot) => {
    const part = train.assembly().object;
    part.position.set(slot.x, trayCabinetHeight + POCKET_TRAY_TOP, slot.z);
    part.rotation.y = slot.turn;
    root.add(part);
    return part;
  });

  /** Where a pair of gears sits on a bracket: their middle, and each one's place from it. */
  const pairOf = (gears: [number, number]) => {
    const [a, b] = gears.map((g) => GEAR_SLOTS[g]);
    const middle = { u: (a.u + b.u) / 2, v: (a.v + b.v) / 2 };
    return { middle, offsets: [a, b].map((slot) => ({ u: slot.u - middle.u, v: slot.v - middle.v })) };
  };
  /** The two gears of a pair, laid out round the group's origin as they sit on the bracket. */
  const gearPair = (gears: [number, number]) => {
    const group = new THREE.Group();
    pairOf(gears).offsets.forEach(({ u, v }, i) => {
      const gear = train.gear(gears[i]);
      gear.position.set(u, 0, v);
      group.add(gear);
    });
    return group;
  };

  const robots = scaras.map(({ base, elbow, quill, stop, offset, role }) => {
    const b = fromTop(...base);
    const e = fromTop(...elbow);
    const q = fromTop(...quill);
    const link1 = dist(b, e);
    const link2 = dist(e, q);
    // The arm keeps the elbow side it is drawn with, wherever it reaches
    const side = Math.sin(yaw(e, q) - yaw(b, e)) < 0 ? -1 : 1;
    const reach = (spot: XZ) => scaraIK(spot.x - b.x, spot.z - b.z, link1, link2, side);
    const carrier = loop.stop(stop);
    const onCarrier: Spot = { x: carrier.x, z: carrier.z, turn: carrier.yaw - Math.PI / 2 };

    // Every cycle: the part from the pick spot to a place spot, taking the places in turn
    let pick: Spot;
    let places: Spot[];
    let part: THREE.Object3D;
    let height: number;
    let surfaces: [number, number]; // pick, place
    /** What waits on the pick spot (shown again once the next one is there). */
    let waiting: THREE.Object3D | null = null;
    /** The twin head of a gear robot: a bar under the tool spanning the pair. */
    let head: THREE.Mesh | null = null;
    if ("gears" in role) {
      const { middle, offsets } = pairOf(role.gears);
      const { x, z } = role.nest;
      pick = { x, z, turn: 0 };
      const cos = Math.cos(onCarrier.turn);
      const sin = Math.sin(onCarrier.turn);
      places = [{ x: carrier.x + middle.u * cos + middle.v * sin, z: carrier.z - middle.u * sin + middle.v * cos, turn: onCarrier.turn }];
      part = gearPair(role.gears);
      height = GEAR_HEIGHT;
      surfaces = [SUPPLY_TOP, PALLET_TOP + BRACKET_THICKNESS];
      const span = { u: offsets[1].u - offsets[0].u, v: offsets[1].v - offsets[0].v };
      head = box(Math.hypot(span.u, span.v) + 0.008, 0.006, 0.008, m.steel, 0, -(TOOL_DROP - 0.003), 0);

      // The pickup nest, fed by a track from each gear's bowl, with the next gears queued on them
      const plate = box(0.07, 0.008, 0.05, m.dark, x, deck + SUPPLY_TOP - 0.004, z);
      plate.userData.workpiece = true;
      root.add(box(0.076, SUPPLY_TOP - 0.008, 0.056, m.robotGrey, x, deck + (SUPPLY_TOP - 0.008) / 2, z), plate);
      role.gears.forEach((g, i) => {
        const spot = { x: x + offsets[i].u, z: z + offsets[i].v };
        const { bowl, via = [] } = GEAR_FEEDS[g];
        const path = [outlets[bowl], ...via, spot];
        const legs = path.slice(1).map((to, n) => {
          const from = path[n];
          return { from, to, length: Math.hypot(to.x - from.x, to.z - from.z) };
        });
        for (const { from, to, length } of legs) {
          const track = box(length, 0.01, 0.022, m.steel, (from.x + to.x) / 2, deck + FEED_TOP - 0.005, (from.z + to.z) / 2);
          track.rotation.y = Math.atan2(-(to.z - from.z), to.x - from.x);
          track.userData.workpiece = true; // the queued gears lie on it
          root.add(track);
        }
        const last = legs[legs.length - 1];
        for (let n = 0; n < 2; n++) {
          const back = (0.06 + n * 2.1 * GEAR_RADII[g]) / last.length;
          if (back > 1) break;
          const queued = train.gear(g);
          queued.position.set(spot.x + (last.from.x - spot.x) * back, deck + FEED_TOP + GEAR_HEIGHT / 2, spot.z + (last.from.z - spot.z) * back);
          root.add(queued);
        }
      });
      waiting = gearPair(role.gears);
      waiting.position.set(x, deck + SUPPLY_TOP + GEAR_HEIGHT / 2, z);
      root.add(waiting);
    } else if ("load" in role) {
      pick = stockSpot;
      places = [onCarrier];
      part = train.bracket();
      height = BRACKET_THICKNESS;
      surfaces = [trayHeight + PARTS_TRAY_TOP, PALLET_TOP];
      waiting = stock;
    } else {
      pick = onCarrier;
      places = slots;
      part = train.assembly().object;
      height = ASSEMBLY_HEIGHT;
      surfaces = [PALLET_TOP, trayHeight + POCKET_TRAY_TOP];
    }

    const from = reach(pick);
    const moves = places.map((place) => {
      const to = reach(place);
      return { swing: [wrap(to.baseAngle - from.baseAngle), to.elbowAngle - from.elbowAngle], by: wrap(place.turn - pick.turn) };
    });
    // Gears are centred on their axis, brackets stand on their underside
    const payload = new THREE.Group();
    payload.position.y = -(TOOL_DROP + GRIP_GAP + ("gears" in role ? height / 2 : height));
    payload.add(part);
    const robot = createScara(m, {
      pedestalHeight: 0.08,
      ...from,
      link1,
      link2,
      offset,
      swing: moves[0].swing,
      dip: strokeTo(surfaces[0], height),
      dipPlace: strokeTo(surfaces[1], height),
      payload,
    });
    robot.object.position.set(b.x, deck, b.z);
    root.add(robot.object);
    if (head) payload.parent!.add(head); // on the quill, shown whether or not it holds anything

    const start = offset * ROBOT_CYCLE;
    const at = (t: number) => {
      const cycle = Math.floor((t - start) / ROBOT_CYCLE); // negative before the first cycle
      return { cycle, u: (t - start) / ROBOT_CYCLE - cycle };
    };
    /** How many cycles have passed `point` by time `t`. */
    const timesDone = (t: number, point: number) => {
      const { cycle, u } = at(t);
      return cycle < 0 ? 0 : cycle + (u < point ? 0 : 1);
    };
    /** Whether the robot has passed `point` of a cycle since the track last stepped. */
    const didSinceStep = (t: number, point: number) => {
      const n = timesDone(t, point) - 1; // the last cycle to pass it
      return n >= 0 && stepsBegun(start + (n + point) * ROBOT_CYCLE) === stepsBegun(t);
    };
    const update = (t: number) => {
      const { cycle, u } = at(t);
      const { swing, by } = moves[Math.max(cycle, 0) % moves.length];
      robot.object.userData.motion.swing = swing;
      robot.update(t);
      // The tool turns the part on the way, so it arrives lying the right way
      const { base: j1, elbow: j2 } = robot.object.userData.joints as { base: number; elbow: number };
      const travelled = workCycle(t, offset).move;
      payload.rotation.y = pick.turn + by * travelled - (j1 + j2 + (swing[0] + swing[1]) * travelled);
      if (head) {
        const { offsets } = pairOf((role as { gears: [number, number] }).gears);
        head.rotation.y = payload.rotation.y + Math.atan2(-(offsets[1].v - offsets[0].v), offsets[1].u - offsets[0].u);
      }
      showPart(part, true); // the tool itself shrinks the payload when it holds nothing
      // The pick spot is empty from the grip until the next part is there
      if (waiting) showPart(waiting, !(cycle >= 0 && u >= GRIP_AT && u < RESTOCK_AT));
    };
    return { role, stop, update, didSinceStep, timesDone };
  });

  const loader = robots.find((r) => "load" in r.role)!;
  const unloader = robots.find((r) => "unload" in r.role)!;
  /** Everything on and round the track at cell time `t`. */
  const run = (t: number) => {
    for (const robot of robots) robot.update(t);
    const position = trackPosition(t);
    loop.moveTo(position);
    // Both wheels turn with the track
    for (const wheel of wheels) wheel.rotation.y = -(position * loop.spacing) / TRACK_HALF;

    // What each carrier holds follows from how far past the loader the stop it stands at (or heads for) is
    onCarriers.forEach(({ bracket, gears }, i) => {
      const d = downstream(i + stepsBegun(t));
      const end = downstream(unloader.stop);
      const held = d === 0 ? loader.didSinceStep(t, RELEASE_AT) : d < end || (d === end && !unloader.didSinceStep(t, GRIP_AT));
      showPart(bracket, held);
      for (const { role, stop, didSinceStep } of robots) {
        if (!("gears" in role)) continue;
        const here = downstream(stop);
        // Mounted at an earlier stop, or at this one since the track arrived
        const mounted = held && (d > here || (d === here && didSinceStep(t, RELEASE_AT)));
        for (const g of role.gears) showPart(gears[g], mounted);
      }
    });

    // Finished parts stay on the right tray until it is full; it is emptied as the next one is picked up
    const emptied = Math.floor(Math.max(unloader.timesDone(t, GRIP_AT) - 1, 0) / slots.length) * slots.length;
    const onTray = unloader.timesDone(t, RELEASE_AT) - emptied;
    finished.forEach((p, i) => showPart(p, i < onTray));
  };
  movers.push({ update: (t) => run(t * SPEED) });

  const update = (t: number) => movers.forEach((part) => part.update(t));
  update(0);
  return { object: root, update };
}
