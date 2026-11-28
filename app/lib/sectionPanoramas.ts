/**
 * A clickable hotspot placed by hand inside a point's 360° video (like Google Street View's arrows): drawn at
 * a fixed direction on the viewing sphere (three.js spherical angles, in radians — the same phi/theta a
 * `THREE.Spherical` uses), and jumps to another point when clicked. Placed by whoever uploads the videos,
 * since only they know where it should really point; nothing here invents a direction on its own.
 */
export type PanoramaLink = {
  id: string;
  targetSectionId: string;
  targetPointId: string;
  phi: number;
  theta: number;
};

/** Shared shape of one uploaded 360° video (client-safe), filmed with a 360° camera while the machines run.
 * A section can have several points (e.g. a wide section needs more than one camera position to be
 * covered), each with its own video. */
export type SectionPanorama = {
  /** RoomSection id the point belongs to (see app/component/room/floorPlan.ts). */
  sectionId: string;
  /** Unique within the section; assigned by the server when the point is created. */
  pointId: string;
  /** Display order within the section (0 = first); set when the point is created. */
  order: number;
  filename: string;
  contentType: string;
  /** Frame size of the uploaded video, reported by the client. */
  width: number;
  height: number;
  size: number;
  /** ISO timestamp of the upload. */
  updatedAt: string;
  /** Hand-placed hotspots inside this point's video, to other points. */
  links: PanoramaLink[];
};

export const MAX_PANORAMA_VIDEO_BYTES = 300 * 1024 * 1024;
export const PANORAMA_VIDEO_ACCEPT = "video/mp4,video/webm,video/quicktime";

/** URL that streams a point's 360° video (the version busts the browser cache after a replace). */
export const sectionPanoramaSrc = (p: SectionPanorama) =>
  `/api/v1/section-panoramas/${encodeURIComponent(p.sectionId)}/${encodeURIComponent(p.pointId)}?v=${encodeURIComponent(p.updatedAt)}`;

/** A point's display label, from its position in the section's ordered list (0 = first). */
export const pointLabel = (index: number) => `Point ${index + 1}`;
