import { isKnownSection, pipeUpload, readContentType, readDimension, readFilename, rangeResponse, rejectBadUpload } from "@/app/lib/api.server";
import { MAX_PANORAMA_VIDEO_BYTES, type SectionPanorama } from "@/app/lib/sectionPanoramas";
import { deletePoint, findPoint, openDownload, openUpload, toPanorama, updateLinks } from "@/app/lib/sectionPanoramas.server";

type Ctx = { params: Promise<{ sectionId: string; pointId: string }> };

async function knownSection(ctx: Ctx) {
  const { sectionId } = await ctx.params;
  return isKnownSection(sectionId) ? sectionId : null;
}

const unknownSection = () => Response.json({ error: "Unknown section." }, { status: 404 });
const unknownPoint = () => Response.json({ error: "Unknown 360° point." }, { status: 404 });

/** GET /api/v1/section-panoramas/:sectionId/:pointId — streams the point's 360° video (supports Range, so it can seek). */
export async function GET(req: Request, ctx: Ctx) {
  const sectionId = await knownSection(ctx);
  if (!sectionId) return unknownSection();
  const { pointId } = await ctx.params;
  const file = await findPoint(sectionId, pointId);
  if (!file) return unknownPoint();

  return rangeResponse(req, file, openDownload, "video/mp4");
}

/**
 * PUT /api/v1/section-panoramas/:sectionId/:pointId — replace an existing point's 360° video (the point
 * must already exist; use POST on the section to add a new point). Body: the raw video file; headers:
 * Content-Type (video/*), X-Filename, X-Width, X-Height (frame size).
 */
export async function PUT(req: Request, ctx: Ctx) {
  const sectionId = await knownSection(ctx);
  if (!sectionId) return unknownSection();
  const { pointId } = await ctx.params;
  const current = await findPoint(sectionId, pointId);
  if (!current) return unknownPoint();

  const contentType = readContentType(req);
  if (!contentType.startsWith("video/")) return Response.json({ error: "Upload a video file (mp4, webm or mov)." }, { status: 415 });
  const rejected = rejectBadUpload(req, "Video", MAX_PANORAMA_VIDEO_BYTES);
  if (rejected) return rejected;

  const width = readDimension(req, "x-width");
  const height = readDimension(req, "x-height");
  // No 2:1 check: see POST on the section route.
  if (!width || !height) return Response.json({ error: "Missing video dimensions." }, { status: 400 });

  const order = current.metadata?.order ?? 0;
  const links = current.metadata?.links ?? []; // a replace keeps the point's hand-placed hotspots
  const upload = await openUpload(readFilename(req, "panorama"), sectionId, pointId, order, contentType, width, height, links);
  const failed = await pipeUpload(req, upload, { noun: "Video", maxBytes: MAX_PANORAMA_VIDEO_BYTES, route: `PUT /api/v1/section-panoramas/${sectionId}/${pointId}`, failMessage: "Could not save the video." });
  if (failed) return failed;
  await deletePoint(sectionId, pointId, upload.id); // the new upload replaces the old one
  const saved = await findPoint(sectionId, pointId);
  return Response.json({ panorama: toPanorama(saved!) });
}

/**
 * PATCH /api/v1/section-panoramas/:sectionId/:pointId — replace the point's hand-placed hotspots (added /
 * removed in the 360° viewer). Body: { links: PanoramaLink[] }. Doesn't touch the video itself.
 */
export async function PATCH(req: Request, ctx: Ctx) {
  const sectionId = await knownSection(ctx);
  if (!sectionId) return unknownSection();
  const { pointId } = await ctx.params;
  if (!(await findPoint(sectionId, pointId))) return unknownPoint();

  let body: { links?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!Array.isArray(body.links)) return Response.json({ error: "links must be an array." }, { status: 400 });
  const links: SectionPanorama["links"] = [];
  for (const raw of body.links) {
    const { id, targetSectionId, targetPointId, phi, theta } = (raw ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || typeof targetSectionId !== "string" || typeof targetPointId !== "string" || typeof phi !== "number" || typeof theta !== "number") {
      return Response.json({ error: "Invalid link." }, { status: 400 });
    }
    links.push({ id, targetSectionId, targetPointId, phi, theta });
  }

  await updateLinks(sectionId, pointId, links);
  const saved = await findPoint(sectionId, pointId);
  return Response.json({ panorama: toPanorama(saved!) });
}

/** DELETE /api/v1/section-panoramas/:sectionId/:pointId — remove the point entirely. */
export async function DELETE(_req: Request, ctx: Ctx) {
  const sectionId = await knownSection(ctx);
  if (!sectionId) return unknownSection();
  const { pointId } = await ctx.params;
  await deletePoint(sectionId, pointId);
  return Response.json({ ok: true });
}
