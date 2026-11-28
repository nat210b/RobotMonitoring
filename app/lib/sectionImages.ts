/** Shared shape of an uploaded section/part image (client-safe). A room section has any number of them: the
 * production steps of its part, in order. */
export type SectionImage = {
  /** RoomSection id the image belongs to (see app/component/room/floorPlan.ts). */
  sectionId: string;
  /** Id of this stored image; a replaced image gets a new one. */
  imageId: string;
  /** Position of the step within the section (lowest first). Not necessarily consecutive. */
  order: number;
  filename: string;
  contentType: string;
  /** Natural pixel dimensions, measured client-side before upload (0 when unknown). */
  width: number;
  height: number;
  size: number;
  /** ISO timestamp of the upload. */
  updatedAt: string;
};

export const MAX_SECTION_IMAGE_BYTES = 20 * 1024 * 1024;

/** How long the slideshow holds each production step before cutting to the next. */
export const SECTION_IMAGE_STEP_MS = 1500;

export const ALLOWED_SECTION_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

export const SECTION_IMAGE_ACCEPT = [...ALLOWED_SECTION_IMAGE_TYPES].join(",");

/** URL that serves one image. A stored image never changes, so the URL can be cached for good. */
export const sectionImageSrc = (image: SectionImage) =>
  `/api/v1/section-images/${encodeURIComponent(image.sectionId)}/${encodeURIComponent(image.imageId)}`;
