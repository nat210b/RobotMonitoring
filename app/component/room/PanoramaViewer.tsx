"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Button, cn } from "../ui";
import type { PanoramaLink } from "@/app/lib/sectionPanoramas";

export type PanoramaPoint = {
  pointId: string;
  label: string;
  src: string;
  /** Hand-placed hotspots inside this point's video, to other points. */
  links: readonly PanoramaLink[];
};

export type PanoramaSectionHotspot = {
  id: string;
  label: string;
  color: string;
  ink: string;
  /** The section's 360° points, in order (#1 first); empty when none have been uploaded yet. */
  points: readonly PanoramaPoint[];
};

export type PanoramaViewerProps = {
  /** Every section, in floor-plan order, used for the bottom hotspot row and the link target picker. */
  sections: readonly PanoramaSectionHotspot[];
  /** Section currently shown. */
  activeSectionId: string;
  /** Point to start at within the active section; its first point when omitted. Read once, at mount. */
  initialPointId?: string;
  /** Jump to another section (texture swap only — sections have no stored 3D position). */
  onJumpToSection: (sectionId: string) => void;
  /** A point's hotspot list changed (added or removed in-image). Persists it (PATCH). */
  onLinksChange: (sectionId: string, pointId: string, links: PanoramaLink[]) => void;
  /** Leave the 360° view and return to the room. */
  onClose: () => void;
  /** Presentation: hotspots can be clicked, but not added or removed. */
  readOnly?: boolean;
  className?: string;
};

/** A click/tap that moved less than this (px) is a click, not a drag-to-look-around. */
const CLICK_TOLERANCE = 6;
/** World radius hotspot markers are drawn at — just inside the video sphere (500), never behind it. */
const MARKER_RADIUS = 480;
/** Camera field of view, in degrees: resting, and zoomed in for the "step forward" jump transition. */
const DEFAULT_FOV = 75;
const ZOOM_FOV = 18;
/** Duration (ms) of each half (zoom in, then back out) of a jump's transition. */
const ZOOM_MS = 220;

/**
 * Full-area "Street View"-style 360° viewer: an inverted sphere textured with a section's looping
 * equirectangular 360° video (the machines at work), with drag-to-look-around (OrbitControls), a bottom row of
 * hotspots to jump between sections, a row of points within the active section (when it has more than one),
 * and — like Street View's arrows — hand-placed hotspots drawn right inside the video that jump straight to
 * another point when clicked. A section's points have no stored position relative to one another, so jumping
 * is a texture swap, not a 3D walk; the hotspots just mark, at a direction the uploader chose by clicking the
 * video, where that jump goes.
 * Its own three.js scene, independent of MachineViewer.tsx.
 */
export function PanoramaViewer({ sections, activeSectionId, initialPointId, onJumpToSection, onLinksChange, onClose, readOnly, className }: PanoramaViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const firstPointOf = (sectionId: string) => sections.find((s) => s.id === sectionId)?.points[0]?.pointId;
  const [activePointId, setActivePointId] = useState<string | undefined>(() => initialPointId ?? firstPointOf(activeSectionId));
  // A link clicked across sections names its target point; the section-change effect below applies it
  // once, instead of defaulting to the new section's first point.
  const pendingPointIdRef = useRef<string | undefined>(undefined);
  const prevSectionIdRef = useRef(activeSectionId);
  useEffect(() => {
    if (activeSectionId !== prevSectionIdRef.current) {
      prevSectionIdRef.current = activeSectionId;
      const pending = pendingPointIdRef.current;
      pendingPointIdRef.current = undefined;
      setActivePointId(pending ?? firstPointOf(activeSectionId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- firstPointOf reads `sections`, already a dep
  }, [activeSectionId, sections]);

  const activeSection = sections.find((s) => s.id === activeSectionId);
  const activePoint = activeSection?.points.find((p) => p.pointId === activePointId);
  const activeSrc = activePoint?.src;
  const activeLinks = activePoint?.links ?? [];

  const jumpToLink = (link: PanoramaLink) => {
    if (link.targetSectionId === activeSectionId) setActivePointId(link.targetPointId);
    else {
      pendingPointIdRef.current = link.targetPointId;
      onJumpToSection(link.targetSectionId);
    }
  };
  const removeLink = (linkId: string) => {
    if (!activeSectionId || !activePointId) return;
    onLinksChange(activeSectionId, activePointId, activeLinks.filter((l) => l.id !== linkId));
  };

  // Placing a new hotspot: edit mode (toggle), then click the video where it should sit, then pick its target.
  const [editMode, setEditMode] = useState(false);
  const [pendingLink, setPendingLink] = useState<{ phi: number; theta: number; x: number; y: number; containerWidth: number; containerHeight: number } | null>(null);
  const [linkTarget, setLinkTarget] = useState(""); // "<sectionId>|<pointId>"
  const linkTargets = sections.flatMap((s) => s.points.filter((p) => !(s.id === activeSectionId && p.pointId === activePointId)).map((p) => ({ value: `${s.id}|${p.pointId}`, label: s.points.length > 1 ? `${s.label} — ${p.label}` : s.label })));
  const saveLink = () => {
    if (!pendingLink || !linkTarget || !activeSectionId || !activePointId) return;
    const [targetSectionId, targetPointId] = linkTarget.split("|");
    onLinksChange(activeSectionId, activePointId, [...activeLinks, { id: crypto.randomUUID(), targetSectionId, targetPointId, phi: pendingLink.phi, theta: pendingLink.theta }]);
    setPendingLink(null);
  };

  // Props/state -> refs, read by the mount-once effect (click handler, render loop), so neither rebuilds the scene.
  const srcRef = useRef<string | undefined>(activeSrc);
  const loadTextureRef = useRef<((src: string | undefined) => void) | null>(null);
  /** Jumping to another point/section: a quick zoom-in, texture swap, zoom back out — never an instant cut. */
  const transitionToRef = useRef<((src: string | undefined) => void) | null>(null);
  const editModeRef = useRef(editMode);
  const onPickRef = useRef<((phi: number, theta: number, x: number, y: number, containerWidth: number, containerHeight: number) => void) | null>(null);
  const linksRef = useRef<readonly PanoramaLink[]>(activeLinks);
  const markerEls = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    editModeRef.current = editMode;
    linksRef.current = activeLinks;
    onPickRef.current = (phi, theta, x, y, containerWidth, containerHeight) => {
      setPendingLink({ phi, theta, x, y, containerWidth, containerHeight });
      setLinkTarget(linkTargets[0]?.value ?? "");
    };
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(75, 1, 1, 1100);
    camera.position.set(0, 0, 0.1);

    // Standard equirectangular-panorama recipe: a big sphere seen from the inside (scale.x = -1 flips
    // the faces so the texture renders on the inner surface, facing the camera at its center).
    const geometry = new THREE.SphereGeometry(500, 60, 40);
    geometry.scale(-1, 1, 1);
    const material = new THREE.MeshBasicMaterial();
    const sphere = new THREE.Mesh(geometry, material);
    scene.add(sphere);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.rotateSpeed = -0.25; // dragging right turns the view left, as if looking around from inside

    // Each point is a looping, muted 360° video (muted so the browser allows autoplay) drawn on the sphere
    // through a VideoTexture. The video on screen keeps playing until the next one has its first frame, so a
    // jump never flashes black; a video that is replaced or still loading when another jump comes is stopped.
    type Clip = { video: HTMLVideoElement; texture: THREE.VideoTexture };
    let shown: Clip | null = null;
    let pending: Clip | null = null;
    let disposed = false;
    const stopClip = (clip: Clip | null) => {
      if (!clip) return;
      clip.video.pause();
      clip.video.removeAttribute("src");
      clip.video.load(); // drops the stream, so a stopped video stops downloading
      clip.texture.dispose();
    };
    const loadTexture = (src: string | undefined) => {
      srcRef.current = src;
      stopClip(pending);
      pending = null;
      if (!src) {
        material.map = null;
        material.needsUpdate = true;
        stopClip(shown);
        shown = null;
        return;
      }
      const video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "auto";
      video.src = src;
      const texture = new THREE.VideoTexture(video);
      texture.colorSpace = THREE.SRGBColorSpace;
      const clip: Clip = { video, texture };
      pending = clip;
      video.addEventListener(
        "loadeddata",
        () => {
          if (disposed || pending !== clip) return;
          material.map = texture;
          material.needsUpdate = true;
          stopClip(shown);
          shown = clip;
          pending = null;
        },
        { once: true },
      );
      video.play().catch(() => {}); // blocked autoplay is retried on the next pointer press (see onPointerDown)
    };
    loadTextureRef.current = loadTexture;
    loadTexture(srcRef.current);

    // Jump transition: zoom the FOV in (feels like stepping forward), swap the texture once fully zoomed
    // in (hidden behind the tight FOV, so the swap itself is never seen), then zoom back out.
    let zoom: { phase: "in" | "out"; start: number; pendingSrc?: string } | null = null;
    const startTransition = (src: string | undefined) => {
      zoom = { phase: "in", start: performance.now(), pendingSrc: src };
    };
    transitionToRef.current = startTransition;

    // Click (not drag) on the sphere, in edit mode, places a new hotspot at the clicked direction.
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let down: { x: number; y: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
      for (const clip of [shown, pending]) if (clip?.video.paused) clip.video.play().catch(() => {});
    };
    const onPointerUp = (e: PointerEvent) => {
      const start = down;
      down = null;
      if (!editModeRef.current || !start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > CLICK_TOLERANCE) return;
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObject(sphere)[0];
      if (!hit) return;
      const s = new THREE.Spherical().setFromVector3(hit.point);
      onPickRef.current?.(s.phi, s.theta, e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const resize = () => {
      const width = container.clientWidth || 1;
      const height = container.clientHeight || 1;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    // Hotspot markers float over the video at their saved direction, reprojected every frame as the view turns.
    const markerDir = new THREE.Vector3();
    const markerProjected = new THREE.Vector3();
    const placeMarkers = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      markerEls.current.forEach((el, id) => {
        const link = linksRef.current.find((l) => l.id === id);
        if (!link) {
          el.style.visibility = "hidden";
          return;
        }
        markerDir.setFromSphericalCoords(MARKER_RADIUS, link.phi, link.theta);
        markerProjected.copy(markerDir).project(camera);
        if (markerProjected.z > 1) {
          el.style.visibility = "hidden";
          return;
        }
        el.style.visibility = "visible";
        el.style.transform = `translate(${((markerProjected.x + 1) / 2) * w}px, ${((1 - markerProjected.y) / 2) * h}px) translate(-50%, -50%)`;
      });
    };

    let frame = 0;
    const loop = () => {
      if (zoom) {
        const k = Math.min(1, (performance.now() - zoom.start) / ZOOM_MS);
        const e = k * k * (3 - 2 * k); // smoothstep: gentle start and stop
        if (zoom.phase === "in") {
          camera.fov = THREE.MathUtils.lerp(DEFAULT_FOV, ZOOM_FOV, e);
          camera.updateProjectionMatrix();
          if (k >= 1) {
            loadTexture(zoom.pendingSrc);
            zoom = { phase: "out", start: performance.now() };
          }
        } else {
          camera.fov = THREE.MathUtils.lerp(ZOOM_FOV, DEFAULT_FOV, e);
          camera.updateProjectionMatrix();
          if (k >= 1) zoom = null;
        }
      }
      controls.update();
      renderer.render(scene, camera);
      placeMarkers();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      loadTextureRef.current = null;
      transitionToRef.current = null;
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      geometry.dispose();
      material.dispose();
      stopClip(pending);
      stopClip(shown);
      renderer.dispose();
      renderer.forceContextLoss(); // free the WebGL context now (browsers cap how many can be open)
      renderer.domElement.remove();
    };
  }, []);

  // Jumping to another section or point swaps the sphere's texture only (camera, controls and geometry are
  // kept), behind a brief zoom-in/zoom-out so it reads as a step forward rather than an instant jump cut.
  useEffect(() => {
    if (activeSrc !== srcRef.current) transitionToRef.current?.(activeSrc);
  }, [activeSrc]);

  return (
    <div className={cn("absolute inset-0 z-20 bg-black", className)}>
      <div ref={containerRef} className="absolute inset-0" />
      <Button
        variant="secondary"
        size="sm"
        className="absolute top-3 left-3 z-30 shadow-md"
        onClick={onClose}
        aria-label="Exit 360° view"
        title="Exit 360° view"
      >
        <ArrowLeft size={16} aria-hidden />
      </Button>
      {/* Hand-placed hotspots inside the video, reprojected every frame by the effect above: a plain
          translucent white square, like Google Street View's navigation markers. */}
      {activeLinks.map((link) => {
        const target = sections.find((s) => s.id === link.targetSectionId);
        const targetPoint = target?.points.find((p) => p.pointId === link.targetPointId);
        // The video this hotspot pointed to was removed: nothing to jump to, so don't draw a dead marker.
        if (!targetPoint) return null;
        const label = target!.points.length > 1 ? `${target!.label} — ${targetPoint.label}` : target!.label;
        return (
          <button
            key={link.id}
            ref={(el) => {
              if (el) markerEls.current.set(link.id, el);
              else markerEls.current.delete(link.id);
            }}
            type="button"
            title={editMode ? `Remove hotspot to ${label}` : `Go to ${label}`}
            aria-label={editMode ? `Remove hotspot to ${label}` : `Go to ${label}`}
            onClick={() => (editMode ? removeLink(link.id) : jumpToLink(link))}
            style={{ position: "absolute", left: 0, top: 0, visibility: "hidden", willChange: "transform" }}
            // transition-colors only: this button's position (the `transform` set every frame below) must
            // snap instantly to the camera, or it visibly lags behind the video while orbiting — a blanket
            // `transition` here eased `transform` too and made the hotspot swim/lag as the view turned.
            className={cn(
              "flex size-10 items-center justify-center rounded-md border text-base leading-none font-bold shadow-lg backdrop-blur transition-colors",
              editMode ? "border-danger bg-danger/30 text-white" : "border-white/80 bg-white/30 text-white hover:bg-white/50",
            )}
          >
            {editMode && "✕"}
          </button>
        );
      })}
      {/* Picking a target for a hotspot just placed. */}
      {pendingLink && (
        <div
          className="absolute z-10 flex w-64 flex-col gap-2 rounded-control border border-brand bg-surface p-3 text-sm shadow-lg"
          style={{ left: Math.min(pendingLink.x, Math.max(0, pendingLink.containerWidth - 272)), top: Math.min(pendingLink.y, Math.max(0, pendingLink.containerHeight - 160)) }}
        >
          <p className="font-medium">Hotspot goes to…</p>
          {linkTargets.length === 0 ? (
            <p className="text-muted">No other 360° points to link to yet.</p>
          ) : (
            <select className="rounded-control border border-line bg-surface px-2 py-1" value={linkTarget} onChange={(e) => setLinkTarget(e.target.value)}>
              {linkTargets.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setPendingLink(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={saveLink} disabled={linkTargets.length === 0}>
              Save
            </Button>
          </div>
        </div>
      )}
      {/* Top of the screen: the active section's own points (only when it has more than one), then the
          edit-mode hint — stacked, so neither covers the other. */}
      <div className="absolute inset-x-0 top-3 flex flex-col items-center gap-2 px-3">
        {activeSection && activeSection.points.length > 1 && (
          <div className="flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-control border border-line bg-surface/80 p-1.5 shadow-lg backdrop-blur">
            {activeSection.points.map((p) => (
              <button
                key={p.pointId}
                type="button"
                onClick={() => setActivePointId(p.pointId)}
                className={cn(
                  "rounded-control border px-2 py-0.5 text-xs font-medium whitespace-nowrap transition",
                  p.pointId === activePointId ? "border-brand text-brand shadow-[0_0_12px_var(--hud-glow)]" : "border-line text-foreground hover:border-brand hover:text-brand",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
        {editMode && (
          <p className="pointer-events-none rounded-control border border-brand bg-surface/90 px-3 py-1.5 text-xs text-foreground shadow-lg">
            Click anywhere in the video to drop a hotspot, or click an existing one (✕) to remove it.
          </p>
        )}
      </div>
      <div className="absolute inset-x-0 bottom-3 flex flex-wrap items-center justify-center gap-2 px-3">
        <div className="flex max-w-full flex-wrap items-center justify-center gap-2 rounded-control border border-line bg-surface/80 p-2 shadow-lg backdrop-blur">
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={s.points.length === 0}
              title={s.points.length === 0 ? "No 360° video yet" : undefined}
              onClick={() => onJumpToSection(s.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-control border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-40",
                s.id === activeSectionId ? "border-brand text-brand shadow-[0_0_12px_var(--hud-glow)]" : "border-line text-foreground hover:border-brand hover:text-brand",
              )}
            >
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
              {s.label}
            </button>
          ))}
        </div>
        {!readOnly && (
          <Button
            variant={editMode ? "primary" : "secondary"}
            size="sm"
            className="shadow-md"
            onClick={() => {
              setEditMode((v) => !v);
              setPendingLink(null);
            }}
            aria-label={editMode ? "Done placing hotspots" : "Add hotspots"}
            title={editMode ? "Done placing hotspots" : "Add hotspots"}
          >
            {editMode ? "Done" : "+"}
          </Button>
        )}
        <Button variant="secondary" size="sm" className="shadow-md" onClick={onClose} aria-label="Exit 360° view" title="Exit 360° view">
          ✕
        </Button>
      </div>
    </div>
  );
}
