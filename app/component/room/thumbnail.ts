import * as THREE from "three";
import { MACHINE_FACTORIES, type MachineType } from "./model";
import { oklch } from "@/app/lib/color";

/** Camera framing shared by the static thumbnail and the live MachineViewer that replaces it, so they line up exactly. */
export const THUMBNAIL_CAMERA = [1, 0.9, 1.2] as const;
export const THUMBNAIL_VIEW_DISTANCE = 2.6;

/** 4:3, the shape of the picture slot it is shown in; rendered at ~3x the slot size for sharpness. */
const WIDTH = 280;
const HEIGHT = 210;

/**
 * Small PNG picture of each machine type's 3D model (data URLs), rendered offscreen in one go. Camera and
 * lighting match MachineViewer's, so a live view can take over from the picture without a jump.
 * Browser only: needs WebGL. Returns an empty map if the context can't be created.
 */
export function renderMachineThumbnails(types: Iterable<MachineType>): Map<MachineType, string> {
  const out = new Map<MachineType, string>();
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return out;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH, HEIGHT);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const camera = new THREE.PerspectiveCamera(35, WIDTH / HEIGHT);
  for (const type of new Set(types)) {
    const { object } = MACHINE_FACTORIES[type]();
    const box = new THREE.Box3().setFromObject(object);
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;

    const scene = new THREE.Scene();
    scene.add(object);
    scene.add(new THREE.HemisphereLight(oklch(1.0000, 0.0000, 0.0), oklch(0.7731, 0.0168, 253.9), 1.6));
    const sun = new THREE.DirectionalLight(oklch(1.0000, 0.0000, 0.0), 1.6);
    sun.position.set(center.x + radius * 2, radius * 4, center.z + radius * 3);
    sun.target.position.copy(center);
    scene.add(sun, sun.target);
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true;
    });

    camera.near = radius * 0.01;
    camera.far = radius * 50;
    camera.updateProjectionMatrix();
    camera.position.copy(center).add(new THREE.Vector3(...THUMBNAIL_CAMERA).normalize().multiplyScalar(radius * THUMBNAIL_VIEW_DISTANCE));
    camera.lookAt(center);

    renderer.render(scene, camera);
    out.set(type, renderer.domElement.toDataURL("image/png"));

    const materials = new Set<THREE.Material>();
    scene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (Array.isArray(child.material) ? child.material : [child.material]).forEach((m) => materials.add(m));
      }
    });
    materials.forEach((m) => m.dispose());
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
