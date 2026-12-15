import { isKnownSection, pipeUpload, readContentType, readDimension, readFilename, rejectBadUpload } from "@/app/lib/api.server";
import { MAX_PANORAMA_VIDEO_BYTES } from "@/app/lib/sectionPanoramas";
import { findPoint, listPanoramaFiles, openUpload, toPanorama } from "@/app/lib/sectionPanoramas.server";

type Ctx = { params: Promise<{ sectionId: string }> };

async function knownSection(ctx: Ctx) {
  const { sectionId } = await ctx.params;
  return isKnownSection(sectionId) ? sectionId : null;
}

const unknown = () => Response.json({ error: "Unknown section." }, { status: 404 });

/**
 * POST /api/v1/section-panoramas/:sectionId — add a new 360° point to the section (a section with a wide
 * floor area can have several, each its own camera position). Body: the raw video file; headers: Content-Type
 * (video/*), X-Filename, X-Width, X-Height (the frame size, measured client-side before upload).
 */
export async function POST(req: Request, ctx: Ctx) {
  const sectionId = await knownSection(ctx);
  if (!sectionId) return unknown();
  const contentType = readContentType(req);
  if (!contentType.startsWith("video/")) return Response.json({ error: "Upload a video file (mp4, webm or mov)." }, { status: 415 });
  const rejected = rejectBadUpload(req, "Video", MAX_PANORAMA_VIDEO_BYTES);
  if (rejected) return rejected;

  const width = readDimension(req, "x-width");
  const height = readDimension(req, "x-height");
  // No 2:1 check: the viewer wraps the whole frame around the sphere, so a squeezed equirectangular video
  // (e.g. a 16:9 export) still maps correctly, just at a lower sharpness.
  if (!width || !height) return Response.json({ error: "Missing video dimensions." }, { status: 400 });

  const order = (await listPanoramaFiles(sectionId)).length;
  const pointId = crypto.randomUUID();
  const upload = await openUpload(readFilename(req, "panorama"), sectionId, pointId, order, contentType, width, height);
  const failed = await pipeUpload(req, upload, { noun: "Video", maxBytes: MAX_PANORAMA_VIDEO_BYTES, route: `POST /api/v1/section-panoramas/${sectionId}`, failMessage: "Could not save the video." });
  if (failed) return failed;
  const saved = await findPoint(sectionId, pointId);
  return Response.json({ panorama: toPanorama(saved!) });
}
