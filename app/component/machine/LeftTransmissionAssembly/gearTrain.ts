import * as THREE from "three";
import { cylinder, type Materials } from "../parts";

/**
 * The product of the LEFT TRANSMISSION ASSEMBLY cell, traced from its photo: a black bracket carrying six
 * white gears, each held by a black screw. Meshes are marked `userData.workpiece`, so the motion check lets
 * them touch each other and the carrier (gears mesh, and are set down on the bracket).
 */

/** Bracket length (m); the other sizes follow from the photo's proportions. */
const LENGTH = 0.11;
export const BRACKET_THICKNESS = 0.006;
/** Height of a gear including its screw head. Every gear has the same, so the tool meets each at one height. */
export const GEAR_HEIGHT = 0.01;
const SCREW_HEIGHT = 0.002;

/** Photo pixels: the middle of the bracket, the direction along it, and its length. */
const CENTRE = [512, 720] as const;
const ALONG = [0.442, -0.897] as const;
const LENGTH_PX = 1470;
const M_PER_PX = LENGTH / LENGTH_PX;

/** Photo pixel → bracket coordinates (m): u along the bracket (+x), v across it (+z). */
function toBracket(px: number, py: number) {
  const x = px - CENTRE[0];
  const y = py - CENTRE[1];
  return { u: (x * ALONG[0] + y * ALONG[1]) * M_PER_PX, v: (-x * ALONG[1] + y * ALONG[0]) * M_PER_PX };
}

const BRACKET_OUTLINE: [number, number][] = [
  [790, 25], [895, 80], [890, 175], [800, 265], [960, 430], [885, 540], [790, 600], [830, 730], [760, 800],
  [690, 800], [690, 920], [620, 1040], [560, 1130], [300, 1340], [215, 1440], [170, 1410], [215, 1315],
  [185, 1295], [125, 1390], [65, 1350], [275, 970], [385, 820], [475, 640], [480, 500], [455, 340], [560, 290],
  [690, 110],
];

/** The six gears: centre and radius in photo pixels, and the teeth drawn. `top` = small gear stacked on it. */
const GEAR_SPECS: { at: [number, number]; r: number; teeth: number; top?: { r: number; teeth: number } }[] = [
  { at: [758, 132], r: 88, teeth: 12 },
  { at: [660, 285], r: 124, teeth: 16 },
  { at: [642, 532], r: 170, teeth: 22 },
  { at: [892, 420], r: 122, teeth: 18, top: { r: 64, teeth: 10 } },
  { at: [548, 778], r: 130, teeth: 16 },
  { at: [422, 1080], r: 245, teeth: 28 },
];

/** Where each gear sits on the bracket (m). */
export const GEAR_SLOTS = GEAR_SPECS.map(({ at }) => toBracket(...at));

/** Outer radius of each gear (m). */
export const GEAR_RADII = GEAR_SPECS.map(({ r }) => r * M_PER_PX);

/** Flat shape standing on y = 0, `height` thick, from outline points (x, z). */
function slab(points: { x: number; z: number }[], height: number) {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p.x, -p.z)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/** Toothed wheel outline: each tooth rises from the root circle, runs along the tip circle and drops again. */
function gearGeometry(radius: number, teeth: number, height: number) {
  const points = Array.from({ length: teeth * 4 }, (_, i) => {
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const r = i % 4 === 1 || i % 4 === 2 ? radius : radius * 0.84;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  });
  return slab(points, height);
}

/** Builders for one machine's brackets and gears; their geometry is made once and shared. */
export function createGearTrain(m: Materials) {
  const bracketGeometry = slab(
    BRACKET_OUTLINE.map(([px, py]) => {
      const { u, v } = toBracket(px, py);
      return { x: u, z: v };
    }),
    BRACKET_THICKNESS,
  );
  const body = GEAR_HEIGHT - SCREW_HEIGHT;
  const wheels = GEAR_SPECS.map(({ r, teeth, top }) => {
    const lower = top ? body * 0.6 : body;
    return [
      { geometry: gearGeometry(r * M_PER_PX, teeth, lower), y: 0 },
      ...(top ? [{ geometry: gearGeometry(top.r * M_PER_PX, top.teeth, body - lower), y: lower }] : []),
    ];
  });
  const mark = <T extends THREE.Object3D>(mesh: T) => {
    mesh.userData.workpiece = true;
    return mesh;
  };

  /** Bare black bracket standing on y = 0. */
  const bracket = () => mark(new THREE.Mesh(bracketGeometry, m.blackSteel));
  /** Gear `i` (0 – 5) with its screw, centred on its axis, y = 0 at its middle height. */
  const gear = (i: number) => {
    const g = new THREE.Group();
    for (const { geometry, y } of wheels[i]) {
      const wheel = mark(new THREE.Mesh(geometry, m.white));
      wheel.position.y = y - GEAR_HEIGHT / 2;
      g.add(wheel);
    }
    g.add(mark(cylinder(0.0024, 0.0024, SCREW_HEIGHT, m.dark, 0, GEAR_HEIGHT / 2 - SCREW_HEIGHT / 2, 0, 10)));
    return g;
  };
  /** Bracket standing on y = 0 with all six gears in place; show or hide each through `bracket` / `gears`. */
  const assembly = () => {
    const object = new THREE.Group();
    const base = bracket();
    const gears = GEAR_SLOTS.map(({ u, v }, i) => {
      const g = gear(i);
      g.position.set(u, BRACKET_THICKNESS + GEAR_HEIGHT / 2, v);
      return g;
    });
    object.add(base, ...gears);
    return { object, bracket: base, gears };
  };

  return { bracket, gear, assembly };
}
